/*
 * Phlix website: PostHog counts, without cookies.
 *
 * Sends two events to PostHog project 579534 (the app's project), straight
 * to PostHog's capture endpoint, with no PostHog library:
 *
 *   $pageview             once per page load
 *   web_app_store_click   a click on a link to Phlix's App Store page
 *                         (app ID 6796820208), on every page that sends
 *                         GA4's app_store_click, and on /beta/ a click on
 *                         the TestFlight link
 *
 * Nothing is stored on the device: no cookies, no localStorage, no
 * sessionStorage. The id that ties a page's events together lives in memory
 * for that page load only. No autocapture and no session recording (there
 * is no library to do either), no person profiles, and PostHog is told not
 * to locate the visitor from the IP address ($geoip_disable).
 *
 * web_app_store_click properties:
 *   page_path        location.pathname
 *   page_section     the same value GA4's app_store_click sends: the nearest
 *                    data-page-section; on the home page the id (or tag) of
 *                    the enclosing section, nav or footer; elsewhere
 *                    blog-nav / blog-cta / blog-footer / blog-inline
 *   link_target      default, camera_upload_cpp (the Camera Upload custom
 *                    product page, ?ppid=), testflight, external_app
 *   lang             the page's <html lang>
 *   referrer_domain  where the visitor came from, or $direct
 *   ct               the App Store campaign token on the link; empty for now
 *
 * The click listener only observes. It never cancels or delays the click,
 * and any error is swallowed, so the link always opens normally.
 */
(function () {
    'use strict';

    var KEY = 'phc_mYiBX7p4iYnpihnFjLQpZdtj8aVYa6y6MMBW9Xo4U4Sd';
    var ENDPOINT = 'https://us.i.posthog.com/i/v0/e/';
    var PHLIX_LINK = 'a[href*="apps.apple.com"][href*="id6796820208"]';
    var TESTFLIGHT_LINK = 'a[href*="apps.apple.com"][href*="id899247664"]';

    function randomId() {
        try {
            if (window.crypto && typeof window.crypto.randomUUID === 'function') {
                return window.crypto.randomUUID();
            }
        } catch (err) { /* fall through */ }
        return 'w' + Date.now().toString(36) + Math.random().toString(36).slice(2);
    }

    var pageId = randomId();

    function referrerDomain() {
        try {
            if (!document.referrer) { return '$direct'; }
            return new URL(document.referrer).hostname || '$direct';
        } catch (err) {
            return '$direct';
        }
    }

    function common() {
        return {
            page_path: location.pathname,
            lang: document.documentElement.getAttribute('lang') || '',
            referrer_domain: referrerDomain(),
            $current_url: location.origin + location.pathname,
            $pathname: location.pathname,
            $host: location.host,
            $referrer: document.referrer || '$direct',
            $referring_domain: referrerDomain(),
            $geoip_disable: true,
            $process_person_profile: false,
            $lib: 'phlix-web',
            $lib_version: '1.0'
        };
    }

    function send(event, extra) {
        try {
            var properties = common();
            for (var name in extra) {
                if (Object.prototype.hasOwnProperty.call(extra, name)) { properties[name] = extra[name]; }
            }
            var body = JSON.stringify({
                api_key: KEY,
                event: event,
                distinct_id: pageId,
                timestamp: new Date().toISOString(),
                properties: properties
            });
            // text/plain keeps it a simple request (no CORS preflight);
            // keepalive lets it finish while the App Store page opens.
            if (window.fetch) {
                window.fetch(ENDPOINT, {
                    method: 'POST', body: body, keepalive: true, credentials: 'omit',
                    headers: { 'Content-Type': 'text/plain' }
                }).catch(function () {});
            } else if (navigator.sendBeacon) {
                navigator.sendBeacon(ENDPOINT, body);
            }
        } catch (err) {
            // Counting must never get in the way of the page: ignore.
        }
    }

    // GA4's page_section, as the home page's inline handler and
    // /blog/track.js work it out.
    function pageSection(link) {
        var named = link.closest('[data-page-section]');
        if (named) { return named.getAttribute('data-page-section'); }
        if (location.pathname === '/' || location.pathname === '/index.html') {
            var section = link.closest('section, nav, footer');
            return section ? (section.id || section.tagName.toLowerCase()) : 'unknown';
        }
        if (link.closest('nav')) { return 'blog-nav'; }
        if (link.closest('.cta-box')) { return 'blog-cta'; }
        if (link.closest('footer')) { return 'blog-footer'; }
        return 'blog-inline';
    }

    function linkTarget(link) {
        var href = link.getAttribute('href') || '';
        if (href.indexOf('id899247664') !== -1) { return 'testflight'; }
        if (href.indexOf('id6796820208') === -1) { return 'external_app'; }
        if (href.indexOf('ppid=') !== -1) { return 'camera_upload_cpp'; }
        return 'default';
    }

    function campaignToken(link) {
        var match = /[?&]ct=([^&#]*)/.exec(link.getAttribute('href') || '');
        return match ? decodeURIComponent(match[1]) : '';
    }

    function onClick(event) {
        try {
            var node = event.target;
            if (node && node.nodeType === 3) { node = node.parentNode; }
            if (!node || typeof node.closest !== 'function') { return; }
            var link = node.closest(PHLIX_LINK) ||
                (location.pathname.indexOf('/beta') === 0 ? node.closest(TESTFLIGHT_LINK) : null);
            if (!link) { return; }
            send('web_app_store_click', {
                page_section: pageSection(link),
                link_target: linkTarget(link),
                ct: campaignToken(link)
            });
        } catch (err) {
            // Ignore: the link opens either way.
        }
    }

    document.addEventListener('click', onClick, { capture: true, passive: true });
    send('$pageview', {});
})();
