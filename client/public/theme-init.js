/* Applied from <head> before first paint so the saved theme does not flash. */
(function () {
  try {
    var theme = window.localStorage.getItem('rostify.theme');
    document.documentElement.setAttribute('data-theme', theme === 'dark' ? 'dark' : 'light');
  } catch (error) {
    document.documentElement.setAttribute('data-theme', 'light');
  }
})();
