/**
 * Netlify serverless endpoint for short-lived Metered TURN credentials.
 *
 * Keep METERED_TURN_API_KEY in Netlify's environment variables. It must never
 * be placed in browser JavaScript or committed to this repository.
 */
exports.handler = async function handler() {
  const appName = (process.env.METERED_APP_NAME || '').trim();
  const apiKey = (process.env.METERED_TURN_API_KEY || '').trim();

  const json = function (statusCode, payload) {
    return {
      statusCode: statusCode,
      headers: {
        'Content-Type': 'application/json; charset=utf-8',
        'Cache-Control': 'no-store, max-age=0'
      },
      body: JSON.stringify(payload)
    };
  };

  if (!appName || !apiKey) {
    return json(503, {
      error: 'TURN relay is not configured on this deployment.',
      code: 'TURN_NOT_CONFIGURED'
    });
  }

  if (!/^[A-Za-z0-9-]+$/.test(appName)) {
    console.error('METERED_APP_NAME has an invalid format.');
    return json(500, {
      error: 'TURN relay configuration is invalid.',
      code: 'TURN_CONFIG_INVALID'
    });
  }

  const controller = new AbortController();
  const timeout = setTimeout(function () { controller.abort(); }, 8000);

  try {
    const url = new URL('https://' + appName + '.metered.live/api/v1/turn/credentials');
    url.searchParams.set('apiKey', apiKey);

    const upstream = await fetch(url.toString(), {
      method: 'GET',
      headers: { 'Accept': 'application/json' },
      cache: 'no-store',
      signal: controller.signal
    });

    if (!upstream.ok) {
      console.error('Metered TURN credential request failed with status:', upstream.status);
      return json(502, {
        error: 'The TURN provider did not issue relay credentials.',
        code: 'TURN_PROVIDER_ERROR'
      });
    }

    const payload = await upstream.json();
    const iceServers = Array.isArray(payload) ?
      payload :
      (payload && Array.isArray(payload.iceServers) ? payload.iceServers : []);

    const hasTurnServer = iceServers.some(function (server) {
      if (!server || typeof server !== 'object') return false;
      const urls = Array.isArray(server.urls) ? server.urls : [server.urls || server.url];
      return urls.some(function (entry) {
        return typeof entry === 'string' && /^turns?:/i.test(entry);
      });
    });

    if (!hasTurnServer) {
      console.error('Metered response did not contain a TURN server.');
      return json(502, {
        error: 'The TURN provider response did not contain a usable relay.',
        code: 'TURN_RESPONSE_INVALID'
      });
    }

    return json(200, { iceServers: iceServers });
  } catch (error) {
    console.error('Could not retrieve Metered TURN credentials:', error.name || 'Error');
    return json(502, {
      error: 'Could not contact the TURN credential provider.',
      code: error.name === 'AbortError' ? 'TURN_PROVIDER_TIMEOUT' : 'TURN_PROVIDER_UNREACHABLE'
    });
  } finally {
    clearTimeout(timeout);
  }
};
