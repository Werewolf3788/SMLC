/* ==========================================================================
   File: smlc-new-tab.js
   Makes every link on the page open in a new tab. It acts at click time, so it
   also covers links that other scripts add later. In-page jumps (#...) and
   email / phone / text links are left alone so they don't leave a blank tab.
   In the installed app, links within the site stay in the app window.
   ========================================================================== */
var smlcStandalone = (window.matchMedia && matchMedia('(display-mode: standalone)').matches) || navigator.standalone === true;
document.addEventListener('click', function (e) {
    var a = e.target.closest && e.target.closest('a[href]');
    if (!a || a.hasAttribute('download')) return;
    if (/^\s*(#|javascript:|mailto:|tel:|sms:|data:)/i.test(a.getAttribute('href'))) return;
    if (smlcStandalone && a.origin === location.origin) return;
    a.target = '_blank';
    a.relList.add('noopener', 'noreferrer');
}, true);
