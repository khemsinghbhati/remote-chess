(function () {
  'use strict';

  const root = document.documentElement;
  const buttons = Array.from(document.querySelectorAll('[data-theme-toggle]'));
  const media = window.matchMedia ? window.matchMedia('(prefers-color-scheme: dark)') : null;
  let storedTheme = null;
  try { storedTheme = window.localStorage.getItem('remoteChessTheme'); } catch (error) {}
  let isDark = storedTheme === 'dark' ? true :
    (storedTheme === 'light' ? false : (media ? media.matches : false));

  function renderTheme() {
    root.dataset.theme = isDark ? 'dark' : 'light';
    buttons.forEach(function (button) {
      button.setAttribute('aria-pressed', isDark ? 'true' : 'false');
      button.textContent = isDark ? '☀ Light mode' : '☾ Dark mode';
      button.setAttribute('aria-label', isDark ? 'Switch to light mode' : 'Switch to dark mode');
    });
    const themeColor = document.querySelector('meta[name="theme-color"]');
    if (themeColor) themeColor.setAttribute('content', isDark ? '#0c1510' : '#f5f7f2');
  }

  buttons.forEach(function (button) {
    button.addEventListener('click', function () {
      isDark = !isDark;
      try { window.localStorage.setItem('remoteChessTheme', isDark ? 'dark' : 'light'); } catch (error) {}
      renderTheme();
    });
  });

  renderTheme();
}());
