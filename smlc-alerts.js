/* ==========================================================================
   File: smlc-alerts.js  |  Daily Community Alerts  |  Clay County, IL
   One county-wide feed (Flora, Louisville, Clay City, Xenia, Sailor Springs,
   Iola, Bible Grove, Ingraham, and the rest of Clay County). Alerts posted
   today stay up until 23:59 Central Time and clear at midnight Central.

   Storage (Firestore, project smlc-fuel-monitor):
     Preferred:  community_alerts/{id}
     Fallback:   local_news/_smlc_alerts/items/{id}
                 (used only when the live rules still deny community_alerts;
                  the parent news doc has no title so it never shows as news)

   Each alert: category, town, location, details, name, dateKey (YYYY-MM-DD
   in America/Chicago), createdAt, expiresAt (23:59:59 Central that day),
   reportCount, hidden.
   ========================================================================== */
(function () {
    'use strict';
    if (window.SMLC_ALERTS) return;

    var CT = 'America/Chicago';
    var PROJECT = 'smlc-fuel-monitor';
    var API_KEY = 'AIzaSyBYPbGWDhPUnCSnPWDP9wtiKe2P5WpinXg';
    var FIRESTORE_ROOT = 'https://firestore.googleapis.com/v1/projects/' + PROJECT +
        '/databases/(default)/documents';
    var PREFERRED = { kind: 'preferred', collection: 'community_alerts' };
    var FALLBACK = { kind: 'fallback', parent: 'local_news/_smlc_alerts', collection: 'items' };
    var STORE_KEY = 'smlcAlertsStore';
    var COOLDOWN_KEY = 'smlcAlertsLastPost';
    var REPORT_KEY = 'smlcAlertsReported';
    var COOLDOWN_MS = 3 * 60 * 1000;
    var REPORT_HIDE_AT = 3;
    var DETAILS_MAX = 280;
    var LOCATION_MAX = 80;
    var NAME_MAX = 24;
    var TOWN_MAX = 40;
    var CATEGORIES = ['Road Hazard', 'Accident', 'Weather', 'Power/Utility', 'Other'];
    var TOWNS = [
        'Clay County (county-wide)', 'Flora', 'Louisville', 'Clay City', 'Xenia',
        'Sailor Springs', 'Iola', 'Bible Grove', 'Ingraham', 'Other / nearby'
    ];
    var ADMIN_EMAIL = 'raykevin71888@gmail.com';
    var ALERT_ICON = 'data:image/svg+xml,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 34 34"><rect width="34" height="34" rx="4" fill="#cc0000"/><path d="M17 7l11 20H6L17 7z" fill="#FFC10E"/><rect x="16" y="14" width="2.4" height="7" fill="#222"/><circle cx="17.2" cy="23.4" r="1.3" fill="#222"/></svg>');
    var BAD_WORDS = [
        'fuck', 'shit', 'bitch', 'asshole', 'bastard', 'damn', 'cunt', 'dick',
        'piss', 'slut', 'whore', 'nigger', 'faggot', 'retard'
    ];

    function pad(n) { return (n < 10 ? '0' : '') + n; }

    function ctParts(d) {
        var p = {};
        new Intl.DateTimeFormat('en-US', {
            timeZone: CT, year: 'numeric', month: '2-digit', day: '2-digit',
            hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23'
        }).formatToParts(d || new Date()).forEach(function (x) { p[x.type] = x.value; });
        return {
            year: p.year, month: p.month, day: p.day,
            hour: Number(p.hour), minute: Number(p.minute), second: Number(p.second)
        };
    }

    function ctDateKey(d) {
        var p = ctParts(d);
        return p.year + '-' + p.month + '-' + p.day;
    }

    function chicagoWallToUtc(ymd, hh, mm, ss) {
        var y = Number(ymd.slice(0, 4));
        var mo = Number(ymd.slice(5, 7));
        var da = Number(ymd.slice(8, 10));
        var utc = Date.UTC(y, mo - 1, da, hh, mm, ss);
        for (var i = 0; i < 4; i++) {
            var p = ctParts(new Date(utc));
            var asIf = Date.UTC(Number(p.year), Number(p.month) - 1, Number(p.day), p.hour, p.minute, p.second);
            var wanted = Date.UTC(y, mo - 1, da, hh, mm, ss);
            utc += wanted - asIf;
        }
        return new Date(utc);
    }

    function expiresAtFor(dateKey) {
        return chicagoWallToUtc(dateKey, 23, 59, 59);
    }

    function nextMidnightCt(d) {
        var key = ctDateKey(d);
        var noon = chicagoWallToUtc(key, 12, 0, 0);
        var nextKey = ctDateKey(new Date(noon.getTime() + 24 * 60 * 60 * 1000));
        return chicagoWallToUtc(nextKey, 0, 0, 0);
    }

    function msUntilMidnightCt(d) {
        return Math.max(0, nextMidnightCt(d).getTime() - (d || new Date()).getTime());
    }

    function formatCountdown(ms) {
        var total = Math.floor(ms / 1000);
        var h = Math.floor(total / 3600);
        var m = Math.floor((total % 3600) / 60);
        var s = total % 60;
        if (h > 0) return h + 'h ' + pad(m) + 'm';
        if (m > 0) return m + 'm ' + pad(s) + 's';
        return s + 's';
    }

    function formatCtTime(d) {
        return (d || new Date()).toLocaleString('en-US', {
            timeZone: CT, hour: 'numeric', minute: '2-digit'
        }) + ' CT';
    }

    function formatCtStamp(iso) {
        var d = iso instanceof Date ? iso : new Date(iso);
        if (isNaN(d)) return '';
        return d.toLocaleString('en-US', {
            timeZone: CT, month: 'short', day: 'numeric',
            hour: 'numeric', minute: '2-digit'
        }) + ' CT';
    }

    function esc(v) {
        return String(v == null ? '' : v).replace(/[&<>"']/g, function (c) {
            return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
        });
    }

    function ls() {
        try { return window.localStorage; } catch (e) { return null; }
    }

    function unwrap(v) {
        if (!v) return null;
        if ('stringValue' in v) return v.stringValue;
        if ('integerValue' in v) return Number(v.integerValue);
        if ('doubleValue' in v) return v.doubleValue;
        if ('booleanValue' in v) return v.booleanValue;
        if ('timestampValue' in v) return v.timestampValue;
        if ('nullValue' in v) return null;
        if ('arrayValue' in v) return (v.arrayValue.values || []).map(unwrap);
        if ('mapValue' in v) {
            var o = {};
            Object.entries(v.mapValue.fields || {}).forEach(function (pair) { o[pair[0]] = unwrap(pair[1]); });
            return o;
        }
        return null;
    }

    function encodeValue(v) {
        if (v === null || v === undefined) return { nullValue: null };
        if (typeof v === 'boolean') return { booleanValue: v };
        if (typeof v === 'number' && isFinite(v) && Math.floor(v) === v) return { integerValue: String(v) };
        if (typeof v === 'number') return { doubleValue: v };
        if (v instanceof Date) return { timestampValue: v.toISOString() };
        return { stringValue: String(v) };
    }

    function encodeFields(obj) {
        var fields = {};
        Object.keys(obj).forEach(function (k) { fields[k] = encodeValue(obj[k]); });
        return fields;
    }

    function decodeDoc(doc) {
        if (!doc || !doc.name) return null;
        var o = { id: doc.name.split('/').pop() };
        Object.entries(doc.fields || {}).forEach(function (pair) { o[pair[0]] = unwrap(pair[1]); });
        return o;
    }

    function storePath(store) {
        if (store.kind === 'fallback') return store.parent + '/' + store.collection;
        return store.collection;
    }

    function rememberedStore() {
        var raw = ls() && ls().getItem(STORE_KEY);
        if (raw === 'fallback') return FALLBACK;
        if (raw === 'preferred') return PREFERRED;
        return null;
    }

    function rememberStore(store) {
        try { if (ls()) ls().setItem(STORE_KEY, store.kind); } catch (e) {}
    }

    function isPermissionError(status, body) {
        if (status === 403 || status === 401) return true;
        var msg = '';
        try { msg = JSON.stringify(body || {}); } catch (e) { msg = String(body || ''); }
        return /permission|PERMISSION_DENIED|insufficient/i.test(msg);
    }

    async function runQuery(store, dateKey) {
        var parent = FIRESTORE_ROOT;
        if (store.kind === 'fallback') parent += '/' + store.parent;
        var url = parent + ':runQuery?key=' + encodeURIComponent(API_KEY);
        var res = await fetch(url, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                structuredQuery: {
                    from: [{ collectionId: store.collection }],
                    where: {
                        fieldFilter: {
                            field: { fieldPath: 'dateKey' },
                            op: 'EQUAL',
                            value: { stringValue: dateKey }
                        }
                    }
                }
            })
        });
        var data = await res.json().catch(function () { return {}; });
        if (!res.ok) {
            var err = new Error((data.error && data.error.message) || ('HTTP ' + res.status));
            err.status = res.status;
            err.body = data;
            throw err;
        }
        return (Array.isArray(data) ? data : []).map(function (row) {
            return row.document ? decodeDoc(row.document) : null;
        }).filter(Boolean);
    }

    async function ensureFallbackParent() {
        var url = FIRESTORE_ROOT + '/local_news/_smlc_alerts?key=' + encodeURIComponent(API_KEY);
        var existing = await fetch(url);
        if (existing.ok) return;
        await fetch(FIRESTORE_ROOT + '/local_news?documentId=_smlc_alerts&key=' + encodeURIComponent(API_KEY), {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                fields: encodeFields({
                    kind: 'smlc_alerts_root',
                    note: 'Parent document for Daily Community Alerts. Not a news story.'
                })
            })
        });
    }

    async function detectStore() {
        var order = [PREFERRED, FALLBACK];
        var lastErr = null;
        for (var i = 0; i < order.length; i++) {
            try {
                await runQuery(order[i], ctDateKey());
                rememberStore(order[i]);
                return order[i];
            } catch (e) {
                lastErr = e;
                if (!isPermissionError(e.status, e.body)) throw e;
            }
        }
        var fail = lastErr || new Error('Alerts storage is unavailable.');
        fail.rulesNeeded = true;
        throw fail;
    }

    function visibleToday(alert, dateKey) {
        if (!alert) return false;
        if (alert.hidden === true) return false;
        if (Number(alert.reportCount || 0) >= REPORT_HIDE_AT) return false;
        if (alert.dateKey && alert.dateKey !== dateKey) return false;
        if (alert.expiresAt) {
            var exp = new Date(alert.expiresAt);
            if (!isNaN(exp) && exp.getTime() < Date.now() && ctDateKey() !== dateKey) return false;
        }
        return true;
    }

    function sortAlerts(list) {
        return list.slice().sort(function (a, b) {
            return (new Date(b.createdAt || 0).getTime() || 0) - (new Date(a.createdAt || 0).getTime() || 0);
        });
    }

    async function listToday(store) {
        var key = ctDateKey();
        var rows = await runQuery(store || await detectStore(), key);
        return sortAlerts(rows.filter(function (a) { return visibleToday(a, key); }));
    }

    function hasUrlSpam(text) {
        return /https?:\/\/|www\.|\b[a-z0-9-]+\.(com|net|org|info|xyz|ru|cn|tk)\b/i.test(text);
    }

    function hasProfanity(text) {
        var s = ' ' + String(text || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ') + ' ';
        return BAD_WORDS.some(function (w) { return s.indexOf(' ' + w + ' ') !== -1; });
    }

    function cooldownLeft() {
        var store = ls();
        if (!store) return 0;
        var last = Number(store.getItem(COOLDOWN_KEY) || 0);
        return Math.max(0, COOLDOWN_MS - (Date.now() - last));
    }

    function markPosted() {
        try { if (ls()) ls().setItem(COOLDOWN_KEY, String(Date.now())); } catch (e) {}
    }

    function reportedIds() {
        try { return JSON.parse((ls() && ls().getItem(REPORT_KEY)) || '{}') || {}; } catch (e) { return {}; }
    }

    function markReported(id) {
        var map = reportedIds();
        map[id] = 1;
        try { if (ls()) ls().setItem(REPORT_KEY, JSON.stringify(map)); } catch (e) {}
    }

    function validateSubmission(input) {
        var category = String(input.category || '').trim();
        var town = String(input.town || '').trim();
        var location = String(input.location || '').trim();
        var details = String(input.details || '').trim();
        var name = String(input.name || '').trim();
        var honey = String(input.website_verify || '').trim();

        if (honey) return { ok: false, silent: true, error: 'Could not post that alert.' };
        if (CATEGORIES.indexOf(category) === -1) return { ok: false, error: 'Pick a category.' };
        if (town && town.length > TOWN_MAX) return { ok: false, error: 'Town / area is too long.' };
        if (!location) return { ok: false, error: 'Add a location, such as an intersection or landmark.' };
        if (location.length > LOCATION_MAX) return { ok: false, error: 'Location must be ' + LOCATION_MAX + ' characters or fewer.' };
        if (!details) return { ok: false, error: 'Add a short description of what is happening.' };
        if (details.length > DETAILS_MAX) return { ok: false, error: 'Details must be ' + DETAILS_MAX + ' characters or fewer.' };
        if (name.length > NAME_MAX) return { ok: false, error: 'Name / initials must be ' + NAME_MAX + ' characters or fewer.' };
        if (hasUrlSpam(location + ' ' + details + ' ' + name + ' ' + town)) {
            return { ok: false, error: 'Please leave web links out of community alerts.' };
        }
        if (hasProfanity(location + ' ' + details + ' ' + name)) {
            return { ok: false, error: 'Please keep the alert family-friendly.' };
        }
        var wait = cooldownLeft();
        if (wait > 0) {
            return { ok: false, error: 'Please wait ' + Math.ceil(wait / 1000) + ' seconds before posting another alert.' };
        }
        return {
            ok: true,
            value: {
                category: category,
                town: town || 'Clay County (county-wide)',
                location: location,
                details: details,
                name: name
            }
        };
    }

    async function createAlert(store, value) {
        var dateKey = ctDateKey();
        var now = new Date();
        var payload = {
            category: value.category,
            town: value.town,
            location: value.location,
            details: value.details,
            name: value.name || '',
            dateKey: dateKey,
            createdAt: now,
            expiresAt: expiresAtFor(dateKey),
            reportCount: 0,
            hidden: false,
            county: 'Clay County, IL'
        };
        if (store.kind === 'fallback') await ensureFallbackParent();
        var url = FIRESTORE_ROOT + '/' + storePath(store) + '?key=' + encodeURIComponent(API_KEY);
        var res = await fetch(url, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ fields: encodeFields(payload) })
        });
        var data = await res.json().catch(function () { return {}; });
        if (!res.ok) {
            var err = new Error((data.error && data.error.message) || ('HTTP ' + res.status));
            err.status = res.status;
            err.body = data;
            err.rulesNeeded = isPermissionError(res.status, data);
            throw err;
        }
        markPosted();
        return decodeDoc(data);
    }

    async function patchAlert(store, id, fields, mask) {
        var url = FIRESTORE_ROOT + '/' + storePath(store) + '/' + encodeURIComponent(id) +
            '?key=' + encodeURIComponent(API_KEY) +
            mask.map(function (f) { return '&updateMask.fieldPaths=' + encodeURIComponent(f); }).join('');
        var res = await fetch(url, {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ fields: encodeFields(fields) })
        });
        var data = await res.json().catch(function () { return {}; });
        if (!res.ok) {
            var err = new Error((data.error && data.error.message) || ('HTTP ' + res.status));
            err.status = res.status;
            err.body = data;
            throw err;
        }
        return decodeDoc(data);
    }

    async function reportAlert(store, alert) {
        if (reportedIds()[alert.id]) return { already: true };
        var next = Number(alert.reportCount || 0) + 1;
        var fields = { reportCount: next };
        var mask = ['reportCount'];
        if (next >= REPORT_HIDE_AT) {
            fields.hidden = true;
            mask.push('hidden');
        }
        await patchAlert(store, alert.id, fields, mask);
        markReported(alert.id);
        return { hidden: next >= REPORT_HIDE_AT, reportCount: next };
    }

    async function deleteAlert(store, id, idToken) {
        var url = FIRESTORE_ROOT + '/' + storePath(store) + '/' + encodeURIComponent(id) +
            '?key=' + encodeURIComponent(API_KEY);
        var headers = {};
        if (idToken) headers.Authorization = 'Bearer ' + idToken;
        var res = await fetch(url, { method: 'DELETE', headers: headers });
        if (!res.ok && res.status !== 404) {
            var data = await res.json().catch(function () { return {}; });
            var err = new Error((data.error && data.error.message) || ('HTTP ' + res.status));
            err.status = res.status;
            throw err;
        }
    }

    function alertsHref() {
        var path = location.pathname.replace(/\\/g, '/');
        if (/\/alerts(\/|$)/i.test(path)) return './';
        return 'alerts/';
    }

    function injectNavLink() {
        var href = alertsHref();
        var lists = [
            document.getElementById('nav-links'),
            document.getElementById('dynamic-menu-links')
        ];
        lists.forEach(function (ul) {
            if (!ul) return;
            var exists = Array.prototype.some.call(ul.querySelectorAll('a'), function (a) {
                return /alerts/i.test(a.getAttribute('href') || '') || /daily alerts/i.test(a.textContent || '');
            });
            if (exists) return;
            var li = document.createElement('li');
            var a = document.createElement('a');
            a.href = href;
            var icon = document.createElement('img');
            icon.className = 'menu-thumb-icon';
            icon.src = ALERT_ICON;
            icon.alt = '';
            a.appendChild(icon);
            var label = document.createElement('span');
            label.textContent = 'Daily Alerts';
            a.appendChild(label);
            if (ul.id === 'dynamic-menu-links') {
                a.target = '_self';
                a.setAttribute('onclick', 'window.closeMobileMenu && window.closeMobileMenu();');
            }
            if (/\/alerts(\/|$)/i.test(location.pathname)) a.className = 'active';
            li.appendChild(a);
            var more = ul.querySelector('.nav-more, .smlc-more-menu');
            var directory = Array.prototype.find.call(ul.querySelectorAll('a'), function (a) {
                return /directory/i.test(a.textContent || '') || /directory/i.test(a.getAttribute('href') || '');
            });
            if (directory && directory.parentNode) ul.insertBefore(li, directory.parentNode);
            else if (more) ul.insertBefore(li, more);
            else ul.appendChild(li);
        });
    }

    function injectMenuItems() {
        if (!Array.isArray(window.smlcMenuItems)) return;
        var exists = window.smlcMenuItems.some(function (it) {
            return it && (/alerts/i.test(it.href || '') || /daily alerts/i.test(it.name || ''));
        });
        if (exists) return;
        window.smlcMenuItems.push({
            name: 'Daily Alerts',
            town: '',
            category: 'more',
            href: alertsHref(),
            target: '_self',
            img: ALERT_ICON
        });
        if (typeof window.renderBottomNav === 'function') window.renderBottomNav();
        else if (typeof renderBottomNav === 'function') renderBottomNav();
    }

    function watchNav() {
        injectNavLink();
        injectMenuItems();
        ['nav-links', 'dynamic-menu-links'].forEach(function (id) {
            var el = document.getElementById(id);
            if (!el || el.__smlcAlertsNav) return;
            el.__smlcAlertsNav = true;
            new MutationObserver(function () { injectNavLink(); injectMenuItems(); }).observe(el, { childList: true });
        });
    }

    async function fillHomeBanner() {
        var bar = document.getElementById('smlc-alerts-banner');
        if (!bar) return;
        var countEl = bar.querySelector('[data-alerts-count]');
        var noteEl = bar.querySelector('[data-alerts-note]');
        try {
            var store = await detectStore();
            var items = await listToday(store);
            bar.hidden = false;
            if (countEl) {
                countEl.textContent = items.length
                    ? (items.length === 1 ? '1 community alert today' : items.length + ' community alerts today')
                    : 'No community alerts posted yet today';
            }
            if (noteEl) {
                noteEl.textContent = items.length
                    ? (items[0].location + (items[0].town ? ' · ' + items[0].town : ''))
                    : 'Road hazards, accidents, weather, and utility issues across Clay County';
            }
        } catch (e) {
            bar.hidden = false;
            if (countEl) countEl.textContent = 'Daily Community Alerts';
            if (noteEl) noteEl.textContent = 'Same-day road, weather, and utility notes for Clay County';
        }
    }

    window.SMLC_ALERTS = {
        CT: CT,
        CATEGORIES: CATEGORIES,
        TOWNS: TOWNS,
        DETAILS_MAX: DETAILS_MAX,
        LOCATION_MAX: LOCATION_MAX,
        NAME_MAX: NAME_MAX,
        REPORT_HIDE_AT: REPORT_HIDE_AT,
        ADMIN_EMAIL: ADMIN_EMAIL,
        PREFERRED: PREFERRED,
        FALLBACK: FALLBACK,
        ctDateKey: ctDateKey,
        ctParts: ctParts,
        expiresAtFor: expiresAtFor,
        nextMidnightCt: nextMidnightCt,
        msUntilMidnightCt: msUntilMidnightCt,
        formatCountdown: formatCountdown,
        formatCtTime: formatCtTime,
        formatCtStamp: formatCtStamp,
        chicagoWallToUtc: chicagoWallToUtc,
        esc: esc,
        detectStore: detectStore,
        listToday: listToday,
        validateSubmission: validateSubmission,
        createAlert: createAlert,
        reportAlert: reportAlert,
        deleteAlert: deleteAlert,
        cooldownLeft: cooldownLeft,
        reportedIds: reportedIds,
        injectNavLink: injectNavLink,
        injectMenuItems: injectMenuItems,
        watchNav: watchNav,
        fillHomeBanner: fillHomeBanner,
        storePath: storePath
    };

    function bootShared() {
        watchNav();
        fillHomeBanner();
        setInterval(function () {
            fillHomeBanner();
            injectNavLink();
            injectMenuItems();
        }, 15000);
    }

    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', bootShared);
    else bootShared();
})();
