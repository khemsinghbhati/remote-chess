/*
 * Environment-specific networking configuration.
 *
 * Leave peerServer as null to use the current public PeerJS signaling service.
 * To use your own TLS-protected PeerServer, set:
 * peerServer: { host: 'signal.example.com', port: 443, path: '/signal', key: 'peerjs' }
 *
 * The same settings are used by PeerJS and the native WebRTC signaling fallback.
 *
 * To use your own STUN/TURN infrastructure, set iceServers to an array:
 * iceServers: [
 *   { urls: 'stun:turn.example.com:3478' },
 *   {
 *     urls: 'turns:turn.example.com:5349',
 *     username: 'SHORT_LIVED_USERNAME',
 *     credential: 'SHORT_LIVED_CREDENTIAL'
 *   }
 * ]
 *
 * Do not put long-lived TURN credentials in a public JavaScript file.
 * Prefer short-lived credentials issued by an authenticated backend.
 * iceTransportPolicy may be 'all' (direct + relay) or 'relay' (TURN only).
 */
window.REMOTE_CHESS_CONFIG = {
  peerServer: null,
  iceServers: null,
  iceTransportPolicy: 'all'
};
