/**
 * OT Portal v2 — Frontend Application (Vanilla JS, No Build)
 * เชื่อมต่อข้อมูลทุกจุดผ่าน api(action, params) ตาม docs/API_CONTRACT.md
 */
(function (global) {
  'use strict';

  var CONFIG = Object.assign(
    {
      MODE: 'prototype',
      API_URL: '',
      GOOGLE_CLIENT_ID: '',
      APP_TITLE: 'OT Im&Ex',
      APP_SUBTITLE: 'ระบบขออนุมัติ OT'
    },
    global.OT_CONFIG || {}
  );

  // ทดสอบในเครื่องเท่านั้น: http://localhost:8767/?mode=live → ใช้ปุ่ม Google Sign-In จริง
  var IS_LOCAL = /^(localhost|127\.0\.0\.1)$/.test(global.location.hostname);
  if (IS_LOCAL && /[?&]mode=live\b/.test(global.location.search)) {
    CONFIG.MODE = 'live';
  }

  var THEME_KEY = 'ot_portal_v2_theme';

  var STATUS_META = {
    pending_sup: {
      label: 'รอ Assistant Manager อนุมัติ',
      icon: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" aria-hidden="true"><circle cx="12" cy="12" r="10"></circle><polyline points="12 6 12 12 16 14"></polyline></svg>'
    },
    pending_mgr: {
      label: 'รอ Manager อนุมัติ',
      icon: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" aria-hidden="true"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"></path><polyline points="14 2 14 8 20 8"></polyline><line x1="9" y1="15" x2="15" y2="15"></line></svg>'
    },
    pending_key: {
      label: 'รอคีย์เข้าระบบ',
      icon: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" aria-hidden="true"><rect x="2" y="4" width="20" height="16" rx="2"></rect><path d="M6 8h.01M10 8h.01M14 8h.01M18 8h.01M8 12h.01M12 12h.01M16 12h.01M7 16h10"></path></svg>'
    },
    keyed: {
      label: 'คีย์เข้าระบบแล้ว',
      icon: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" aria-hidden="true"><polyline points="20 6 9 17 4 12"></polyline></svg>'
    },
    rejected: {
      label: 'ไม่อนุมัติ',
      icon: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" aria-hidden="true"><line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line></svg>'
    }
  };

  var FLAG_META = {
    overlap: {
      label: 'เวลาทับกัน',
      severity: 'critical',
      title: 'เวลาทับกับคำขออื่นของพนักงานคนเดียวกันในวันเดียวกัน (ควรตรวจสอบก่อนอนุมัติ)'
    },
    consecutive_5d: {
      label: 'ติดกัน ≥ 5 วัน',
      severity: 'warn',
      title: 'ทำ OT ติดต่อกันตั้งแต่ 5 วันขึ้นไป (เกณฑ์ตัวอย่าง รอยืนยัน)'
    },
    over_4h: {
      label: 'เกิน 4 ชม.',
      severity: 'warn',
      title: 'ชั่วโมงในรายการนี้เกิน 4 ชม. (เกณฑ์ตัวอย่าง รอยืนยัน)'
    },
    month_over_40h: {
      label: 'เดือนนี้ > 40 ชม.',
      severity: 'warn',
      title: 'ยอดรวมเดือนนี้ของพนักงานคนนี้เกิน 40 ชม. (เกณฑ์ตัวอย่าง รอยืนยัน)'
    }
  };

  var ROLE_LABEL_TH = {
    employee: 'พนักงาน',
    supervisor: 'Assistant Manager',
    manager: 'Manager',
    coordinator: 'ผู้ประสานงาน'
  };

  var TH_MONTHS_SHORT = ['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'];
  var TH_DAYS_SHORT = ['อา.', 'จ.', 'อ.', 'พ.', 'พฤ.', 'ศ.', 'ส.'];

  var appState = {
    isLoggedIn: CONFIG.MODE === 'prototype',
    simulateLine: false,
    idToken: '',
    me: null,
    activeView: 'list',
    activeTab: 'pending',
    filterMonth: '',
    filterName: '',
    filterQuery: '',
    summaryMonth: '',
    lastSummary: null,
    isSubmitting: false,
    busyIds: {},
    pendingReject: null,
    pendingConfirm: null,
    filtersOpenMobile: false,
    lastItemsMap: {},
    listReqSeq: 0,
    summaryReqSeq: 0,
    sessionSeq: 0,
    loginState: '',
    unsureSubmit: null,
    lastCounts: null
  };

  var dom = {};

  /* ========================================================================
     1. Single API Layer — api(action, params)
     ======================================================================== */
  var API_TIMEOUT_MS = 30000;
  var WRITE_ACTIONS = { submitRequest: true, approve: true, reject: true, confirmKey: true };

  // Apps Script ค้างเป็นช่วง ๆ ได้ (พบ 2026-12-01): บางคำขอไม่ตอบเลย ขณะที่คำขอถัดไปตอบใน 1–2 วินาที
  // → ไม่มีคำตอบใน every ให้ส่งอีกครั้งโดยไม่ยกเลิกครั้งเดิม ใช้คำตอบแรกที่ได้
  // คำสั่งบันทึกส่งซ้ำได้เพราะ API v7 กันซ้ำเอง: submitRequest ด้วย clientRequestId + เวลาทับ,
  // approve/reject/confirmKey ด้วย rev + expectedStatus ใต้ lock (ครั้งที่ 2 ได้ CONFLICT ไม่เขียน ไม่ส่งอีเมล)
  var READ_PLAN = { every: 5000, tries: 5, deadline: API_TIMEOUT_MS };
  var WRITE_PLAN = { every: 8000, tries: 4, deadline: 40000 };
  var FAIL_DELAY_MS = 500;

  function callHedged(action, params, token, plan) {
    var body = JSON.stringify({ action: action, idToken: token, params: params || {} });
    return new Promise(function (resolve, reject) {
      var done = false;
      var started = 0;
      var failed = 0;
      var ctrls = [];
      var nextTimer = null;
      var deadlineTimer = setTimeout(function () {
        giveUp(true);
      }, plan.deadline);

      function cleanup() {
        done = true;
        clearTimeout(nextTimer);
        clearTimeout(deadlineTimer);
        ctrls.forEach(function (c) {
          c.abort();
        });
      }
      function giveUp(timedOut) {
        if (done) return;
        cleanup();
        var err = new Error('no answer');
        err.timedOut = timedOut;
        reject(err);
      }
      function schedule(ms) {
        clearTimeout(nextTimer);
        nextTimer = setTimeout(launch, ms);
      }
      function launch() {
        if (done || started >= plan.tries) return;
        if (token !== appState.idToken) return giveUp(false); // ออกจากระบบ/ล็อกอินใหม่ระหว่างรอ
        started += 1;
        var ctrl = typeof AbortController === 'function' ? new AbortController() : null;
        if (ctrl) ctrls.push(ctrl);
        fetch(CONFIG.API_URL, {
          method: 'POST',
          headers: { 'Content-Type': 'text/plain;charset=utf-8' },
          body: body,
          signal: ctrl ? ctrl.signal : undefined
        })
          .then(function (res) {
            return res.json();
          })
          .then(
            function (res) {
              if (done) return;
              cleanup();
              resolve({ res: res, attempts: started });
            },
            function () {
              if (done) return;
              failed += 1;
              if (failed >= plan.tries) giveUp(false);
              else if (started < plan.tries) schedule(FAIL_DELAY_MS);
            }
          );
        if (started < plan.tries) schedule(plan.every);
      }
      launch();
    });
  }

  function api(action, params) {
    if (CONFIG.MODE !== 'live' || !CONFIG.API_URL) {
      return global.OT_MOCK.call(action, params);
    }

    var sentToken = appState.idToken;
    var isWrite = !!WRITE_ACTIONS[action];

    return callHedged(action, params, sentToken, isWrite ? WRITE_PLAN : READ_PLAN)
      .then(function (out) {
        var e = out.res && out.res.ok === false && out.res.error;
        if (isWrite && out.attempts > 1 && e && e.code === 'CONFLICT') {
          // ส่งมากกว่า 1 ครั้งแล้วได้ CONFLICT: ครั้งแรกอาจบันทึกไปแล้วแต่คำตอบหาย
          return {
            ok: false,
            error: { code: 'UNSURE', message: 'อาจบันทึกไปแล้วตั้งแต่ครั้งแรก หรือรายการถูกเปลี่ยน กรุณาเปิดรายการตรวจก่อนกดซ้ำ' }
          };
        }
        return out.res;
      })
      .catch(function (err) {
        var timedOut = !!(err && err.timedOut);
        if (isWrite) {
          // คำสั่งบันทึก: ไม่มีคำตอบ ≠ ไม่ได้บันทึก ห้ามบอกให้กดซ้ำทันที
          return {
            ok: false,
            error: { code: 'UNSURE', message: 'ยังไม่ได้รับคำตอบ อาจบันทึกไปแล้ว รอสักครู่แล้วเปิดรายการตรวจก่อนกดซ้ำ' }
          };
        }
        return {
          ok: false,
          error: {
            code: timedOut ? 'TIMEOUT' : 'SERVER',
            message: timedOut
              ? 'ระบบตอบช้าเกิน ' + Math.round(API_TIMEOUT_MS / 1000) + ' วินาที กรุณาลองใหม่อีกครั้ง'
              : 'ไม่สามารถเชื่อมต่อเซิร์ฟเวอร์ได้ กรุณาลองใหม่อีกครั้ง'
          }
        };
      })
      .then(function (res) {
        // โทเคนหมดอายุ/ไม่ถูกต้อง → กลับหน้าล็อกอิน (Google จะออกโทเคนใหม่ให้อัตโนมัติถ้ายังล็อกอินอยู่)
        // คำตอบที่มาช้าของโทเคนเก่าต้องไม่เตะเซสชันใหม่ออก
        if (res && res.ok === false && res.error && res.error.code === 'AUTH' && sentToken === appState.idToken) {
          expireSession('เซสชันหมดอายุ กรุณาเข้าสู่ระบบอีกครั้ง');
        }
        return res;
      });
  }

  /* ========================================================================
     1b. Google Sign-In จริง (โหมด live) — Google Identity Services
     ======================================================================== */
  var gisReady = false;

  function isLive() {
    return CONFIG.MODE === 'live';
  }

  function showLoginError(msg) {
    dom.loginError.textContent = msg || '';
    dom.loginError.classList.toggle('hidden', !msg);
  }

  function initGis() {
    if (!CONFIG.GOOGLE_CLIENT_ID) {
      showLoginError('ยังไม่ได้ตั้งค่า GOOGLE_CLIENT_ID ใน config.js');
      return;
    }
    if (global.google && global.google.accounts && global.google.accounts.id) {
      setupGis();
      return;
    }
    var s = document.createElement('script');
    s.src = 'https://accounts.google.com/gsi/client';
    s.async = true;
    s.defer = true;
    s.onload = setupGis;
    s.onerror = function () {
      showLoginError('โหลดปุ่ม Google Sign-In ไม่สำเร็จ ตรวจอินเทอร์เน็ตแล้วรีเฟรชหน้า');
    };
    document.head.appendChild(s);
  }

  function setupGis() {
    var gid = global.google.accounts.id;
    gid.initialize({
      client_id: CONFIG.GOOGLE_CLIENT_ID,
      callback: handleCredential,
      auto_select: true,
      cancel_on_tap_outside: false,
      use_fedcm_for_prompt: true
    });
    gisReady = true;
    renderGisButton();
    if (!appState.isLoggedIn && !isLineBrowser()) gid.prompt();
  }

  function renderGisButton() {
    if (!gisReady || !dom.gisButtonHost) return;
    dom.gisButtonHost.innerHTML = '';
    var w = Math.max(200, Math.min(360, dom.gisButtonHost.clientWidth || 320));
    global.google.accounts.id.renderButton(dom.gisButtonHost, {
      type: 'standard',
      theme: 'outline',
      size: 'large',
      text: 'signin_with',
      shape: 'rectangular',
      locale: 'th',
      width: w
    });
  }

  // สถานะหน้าล็อกอิน: 'wait' = กำลังเข้าสู่ระบบ · 'retry' = มีปุ่มลองใหม่ · '' = ปกติ
  var loginUi = null;
  function setLoginState(state) {
    appState.loginState = state;
    if (!loginUi) {
      loginUi = { wait: document.createElement('div'), retry: document.createElement('button') };
      loginUi.wait.className = 'loading-banner hidden';
      loginUi.wait.setAttribute('role', 'status');
      loginUi.wait.textContent = 'กำลังเข้าสู่ระบบ... อาจใช้เวลาถึง ' + Math.round(API_TIMEOUT_MS / 1000) + ' วินาที';
      loginUi.retry.type = 'button';
      loginUi.retry.className = 'btn btn-accent btn-block hidden';
      loginUi.retry.style.marginBottom = '12px';
      loginUi.retry.textContent = 'ลองใหม่';
      loginUi.retry.addEventListener('click', startSession);
      dom.loginError.parentNode.insertBefore(loginUi.retry, dom.loginError.nextSibling);
      dom.loginError.parentNode.insertBefore(loginUi.wait, dom.loginError.nextSibling);
    }
    loginUi.wait.classList.toggle('hidden', state !== 'wait');
    loginUi.retry.classList.toggle('hidden', state !== 'retry');
    dom.gisButtonHost.classList.toggle('hidden', state === 'wait' || !isLive());
  }

  function startSession() {
    if (!appState.idToken) return;
    appState.isLoggedIn = true;
    showLoginError('');
    setLoginState('wait');
    loadSession();
  }

  function handleCredential(resp) {
    if (!resp || !resp.credential) return;
    appState.idToken = resp.credential;
    startSession();
  }

  function expireSession(msg) {
    if (!isLive()) return;
    appState.idToken = '';
    appState.isLoggedIn = false;
    appState.me = null;
    renderAuthVisibility();
    showLoginError(msg);
    if (gisReady) global.google.accounts.id.prompt();
  }

  function signOut() {
    if (gisReady) global.google.accounts.id.disableAutoSelect();
    appState.sessionSeq++; // คำตอบที่ค้างอยู่ต้องไม่ล็อกอินกลับเข้าไปเอง
    appState.unsureSubmit = null;
    appState.idToken = '';
    appState.isLoggedIn = false;
    appState.me = null;
    renderAuthVisibility();
    showLoginError('');
    showToast('ออกจากระบบแล้ว');
  }

  /* ========================================================================
     2. Utility Functions
     ======================================================================== */
  function escapeHtml(str) {
    return String(str == null ? '' : str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function makeUuid() {
    if (global.crypto && typeof global.crypto.randomUUID === 'function') {
      return global.crypto.randomUUID();
    }
    return 'req-' + Date.now() + '-' + Math.random().toString(16).slice(2, 10);
  }

  function ymdOffset(days) {
    var d = new Date();
    d.setDate(d.getDate() + (days || 0));
    var m = d.getMonth() + 1;
    var day = d.getDate();
    return d.getFullYear() + '-' + (m < 10 ? '0' + m : m) + '-' + (day < 10 ? '0' + day : day);
  }

  function todayYmd() {
    return ymdOffset(0);
  }

  function formatThaiDate(ymd) {
    if (!ymd || !/^\d{4}-\d{2}-\d{2}$/.test(ymd)) return ymd || '';
    var p = ymd.split('-');
    var dt = new Date(Number(p[0]), Number(p[1]) - 1, Number(p[2]));
    var dayName = TH_DAYS_SHORT[dt.getDay()];
    var monthName = TH_MONTHS_SHORT[dt.getMonth()];
    var beYear = dt.getFullYear() + 543;
    return dayName + ' ' + dt.getDate() + ' ' + monthName + ' ' + beYear;
  }

  function formatMonthLabel(ym) {
    if (!ym || !/^\d{4}-\d{2}$/.test(ym)) return ym || '';
    var p = ym.split('-');
    var mIdx = Number(p[1]) - 1;
    var beYear = Number(p[0]) + 543;
    return TH_MONTHS_SHORT[mIdx] + ' ' + beYear;
  }

  function formatIsoShort(iso) {
    if (!iso) return '';
    var m = /^(\d{4}-\d{2}-\d{2})T(\d{2}:\d{2})/.exec(iso);
    if (!m) return iso;
    var p = m[1].split('-');
    return Number(p[2]) + ' ' + TH_MONTHS_SHORT[Number(p[1]) - 1] + ' ' + m[2];
  }

  function formatHoursFromDecimal(val) {
    var totalMin = Math.round((Number(val) || 0) * 60);
    if (totalMin <= 0) return '0 ชม.';
    var h = Math.floor(totalMin / 60);
    var m = totalMin % 60;
    if (h > 0 && m > 0) return h + ' ชม. ' + m + ' นาที';
    if (h > 0) return h + ' ชม.';
    return m + ' นาที';
  }

  // กฎเวลาพัก (ผู้ใช้ยืนยัน 2026-11-27) ตรงกับ API workMinutes_:
  // วันอาทิตย์ หักเวลาที่ทับ 12:00–13:00 · วันปกติ ถ้ารวม ≥ 2 ชม. 30 นาที หัก 30 นาที
  function calcHoursLocal(start, end, isSunday) {
    if (!start || !end) return { valid: false, minutes: 0, hours: 0, hoursText: '', lunch: 0 };
    var sp = String(start).split(':');
    var ep = String(end).split(':');
    if (sp.length !== 2 || ep.length !== 2) return { valid: false, minutes: 0, hours: 0, hoursText: '', lunch: 0 };
    var sMin = Number(sp[0]) * 60 + Number(sp[1]);
    var eMin = Number(ep[0]) * 60 + Number(ep[1]);
    if (isNaN(sMin) || isNaN(eMin) || eMin <= sMin) {
      return { valid: false, minutes: 0, hours: 0, hoursText: '', lunch: 0 };
    }
    var raw = eMin - sMin;
    var lunch = isSunday ? Math.max(0, Math.min(eMin, 780) - Math.max(sMin, 720)) : raw >= 150 ? 30 : 0;
    var diff = eMin - sMin - lunch;
    var h = Math.floor(diff / 60);
    var m = diff % 60;
    var text = h > 0 && m > 0 ? h + ' ชม. ' + m + ' นาที' : h > 0 ? h + ' ชม.' : m + ' นาที';
    return { valid: true, minutes: diff, hours: Math.round((diff / 60) * 100) / 100, hoursText: text, lunch: lunch };
  }

  function isLineBrowser() {
    if (appState.simulateLine) return true;
    return /Line\//i.test(navigator.userAgent || '');
  }

  function buildExternalBrowserUrl() {
    var href = global.location.href;
    if (/openExternalBrowser=1/.test(href)) return href;
    return href + (href.indexOf('?') === -1 ? '?openExternalBrowser=1' : '&openExternalBrowser=1');
  }

  function hasRole(role) {
    return appState.me && Array.isArray(appState.me.roles) && appState.me.roles.indexOf(role) !== -1;
  }

  function isEmployeeOnly() {
    return !hasRole('supervisor') && !hasRole('manager') && !hasRole('coordinator');
  }

  function primaryRoleLabel() {
    if (hasRole('manager')) return ROLE_LABEL_TH.manager;
    if (hasRole('coordinator')) return ROLE_LABEL_TH.coordinator;
    if (hasRole('supervisor')) return ROLE_LABEL_TH.supervisor;
    return ROLE_LABEL_TH.employee;
  }

  var toastTimer = null;

  // แสดงข้อผิดพลาดพร้อมปุ่มลองใหม่แทนเนื้อหา (กันค้างที่โครงโหลด หรือเหลือรายการเก่าให้กดผิด)
  function renderLoadError(host, message, retry) {
    host.innerHTML =
      '<div class="empty-state"><p>' + escapeHtml(message) + '</p>' +
      '<button type="button" class="btn btn-secondary" style="margin-top:12px">ลองใหม่</button></div>';
    host.querySelector('button').addEventListener('click', retry);
  }

  function showToast(message, isError, ms) {
    dom.toastStack.innerHTML = '';
    if (toastTimer) clearTimeout(toastTimer);
    var el = document.createElement('div');
    el.className = 'toast' + (isError ? ' is-error' : '');
    el.textContent = message;
    dom.toastStack.appendChild(el);
    toastTimer = setTimeout(function () {
      if (el.parentNode) el.parentNode.removeChild(el);
    }, ms || 2400);
  }

  /* ========================================================================
     3. Theme Management (Light / Dark)
     ======================================================================== */
  function applyTheme(theme) {
    document.documentElement.setAttribute('data-theme', theme);
    var isDark = theme === 'dark';
    dom.iconSun.classList.toggle('hidden', !isDark);
    dom.iconMoon.classList.toggle('hidden', isDark);
    try {
      global.localStorage.setItem(THEME_KEY, theme);
    } catch (err) {
      // ignore
    }
  }

  function initTheme() {
    var saved = '';
    try {
      saved = global.localStorage.getItem(THEME_KEY) || '';
    } catch (err) {
      saved = '';
    }
    if (saved === 'dark' || saved === 'light') {
      applyTheme(saved);
    } else if (global.matchMedia && global.matchMedia('(prefers-color-scheme: dark)').matches) {
      applyTheme('dark');
    } else {
      applyTheme('light');
    }
  }

  /* ========================================================================
     4. Login & LINE In-App Browser Handling
     ======================================================================== */
  function renderLoginView() {
    var inLine = isLineBrowser();
    dom.lineBanner.classList.toggle('hidden', !inLine);
    dom.googleLoginBlock.classList.toggle('hidden', inLine);
    dom.lineExternalLink.href = buildExternalBrowserUrl();
    dom.protoLoginBox.classList.toggle('hidden', CONFIG.MODE !== 'prototype');
    // live = ปุ่มจริงของ Google · prototype = ปุ่มจำลอง
    dom.btnGoogleSignIn.classList.toggle('hidden', isLive());
    dom.gisButtonHost.classList.toggle('hidden', !isLive() || appState.loginState === 'wait');
    if (isLive() && !inLine) renderGisButton();
    dom.btnSimLine.classList.toggle('is-active', appState.simulateLine);
  }

  function renderAuthVisibility() {
    var logged = appState.isLoggedIn;
    dom.viewLogin.classList.toggle('hidden', logged);
    dom.appMain.classList.toggle('hidden', !logged);
    dom.desktopNav.classList.toggle('hidden', !logged);
    dom.bottomNav.classList.toggle('hidden', !logged);
    dom.headerUserChip.classList.toggle('hidden', !logged);
    dom.mobileUserBar.classList.toggle('hidden', !logged);
    dom.btnToggleLogin.classList.toggle('is-active', !logged);
    dom.btnSignOut.classList.toggle('hidden', !(isLive() && logged));
    if (!logged) {
      renderLoginView();
    }
  }

  /* ========================================================================
     5. Navigation & Session Boot
     ======================================================================== */
  function defaultTabForCurrentRole() {
    if (hasRole('coordinator') && !hasRole('manager')) return 'pending_key';
    if (isEmployeeOnly()) return 'mine';
    return 'pending';
  }

  function setView(viewName) {
    appState.activeView = viewName;
    var views = {
      submit: dom.viewSubmit,
      list: dom.viewList,
      summary: dom.viewSummary,
      leave: dom.viewLeave
    };
    Object.keys(views).forEach(function (k) {
      views[k].classList.toggle('hidden', k !== viewName);
    });

    var navBtns = document.querySelectorAll('[data-nav]');
    for (var i = 0; i < navBtns.length; i++) {
      navBtns[i].classList.toggle('is-active', navBtns[i].getAttribute('data-nav') === viewName);
    }

    if (viewName === 'submit') {
      dom.submitFormPanel.classList.remove('hidden');
      dom.submitSuccessPanel.classList.add('hidden');
      updateSubmitDateAndTimePreview();
    } else if (viewName === 'list') {
      refreshList();
    } else if (viewName === 'summary') {
      refreshSummary();
    }
  }

  function loadSession() {
    var seq = ++appState.sessionSeq;
    return api('me').then(function (res) {
      if (seq !== appState.sessionSeq) return; // มีการล็อกอินรอบใหม่กว่า
      if (isLive()) setLoginState('');
      if (!res.ok) {
        var code = res.error && res.error.code;
        if (isLive() && code === 'FORBIDDEN') {
          // บัญชี Google นี้ไม่อยู่ในรายชื่อ หรือไม่ Active → กลับหน้าล็อกอินพร้อมเหตุผล
          appState.isLoggedIn = false;
          appState.idToken = '';
          if (gisReady) global.google.accounts.id.disableAutoSelect();
          renderAuthVisibility();
          showLoginError(res.error.message || 'บัญชีนี้ยังไม่อยู่ในรายชื่อ ติดต่อผู้ดูแลระบบ');
          return;
        }
        if (code === 'AUTH') return; // api() พากลับหน้าล็อกอินแล้ว
        var msg = (res.error && res.error.message) || 'ไม่สามารถโหลดข้อมูลผู้ใช้ได้';
        if (isLive()) {
          // ยังไม่รู้ว่าเป็นใคร → อยู่หน้าล็อกอิน เก็บโทเคนไว้ให้กด "ลองใหม่"
          appState.isLoggedIn = false;
          appState.me = null;
          renderAuthVisibility();
          showLoginError(msg);
          setLoginState('retry');
          return;
        }
        showToast(msg, true);
        return;
      }
      appState.me = res.data;
      var roleText = primaryRoleLabel();
      dom.headerUserName.textContent = appState.me.name;
      dom.headerUserRole.textContent = roleText;
      dom.mobileUserName.textContent = appState.me.name;
      dom.mobileUserRole.textContent = roleText;
      dom.submitUserName.textContent = appState.me.name;
      dom.submitUserRole.textContent = roleText;

      var listText = isEmployeeOnly() ? 'คำขอของฉัน' : 'รายการ & อนุมัติ';
      dom.desktopListLabel.textContent = listText;
      dom.mobileListLabel.textContent = isEmployeeOnly() ? 'คำขอของฉัน' : 'รายการ';

      renderReasonPresets();
      updateSubmitDateAndTimePreview();

      // ตั้งค่าเริ่มต้นแท็บตาม role เมื่อเปลี่ยนผู้ใช้
      appState.activeTab = defaultTabForCurrentRole();
      appState.filterName = '';
      appState.filterQuery = '';
      dom.filterSearch.value = '';
      dom.filterName.value = '';

      renderAuthVisibility();
      if (appState.isLoggedIn) {
        setView(appState.activeView);
        if (appState.activeView !== 'list') {
          // โหลด badge ตัวเลขนับรอไว้ที่เมนูด้วย
          refreshNavBadgeOnly();
        }
      }
    });
  }

  function refreshNavBadgeOnly() {
    api('listRequests', { tab: defaultTabForCurrentRole(), month: null, q: '', name: '' }).then(function (res) {
      if (res.ok && res.data && res.data.counts) {
        updateNavBadges(res.data.counts);
      }
    });
  }

  function updateNavBadges(counts) {
    var n = 0;
    if (hasRole('coordinator') && !hasRole('manager')) {
      n = counts.pending_key || 0;
    } else if (!isEmployeeOnly()) {
      n = counts.pending || 0;
    } else {
      n = counts.pending || 0;
    }
    var show = n > 0;
    dom.desktopPendingBadge.textContent = String(n);
    dom.desktopPendingBadge.classList.toggle('hidden', !show);
    dom.mobilePendingBadge.textContent = String(n);
    dom.mobilePendingBadge.classList.toggle('hidden', !show);
  }

  /* ========================================================================
     6. View 1 — Submit OT Form
     ======================================================================== */
  function renderReasonPresets() {
    var reasons = (appState.me && appState.me.reasons) || [];
    dom.reasonPresets.innerHTML = reasons
      .map(function (r) {
        return (
          '<button type="button" class="reason-btn" data-reason="' +
          escapeHtml(r) +
          '">' +
          escapeHtml(r) +
          '</button>'
        );
      })
      .join('');
  }

  function getHolidayStatus(dateStr) {
    var holidays = (appState.me && appState.me.holidays) || [];
    var holidayName = '';
    for (var i = 0; i < holidays.length; i++) {
      if (holidays[i].date === dateStr) {
        holidayName = holidays[i].name;
        break;
      }
    }
    var isSunday = false;
    if (/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) {
      var p = dateStr.split('-');
      var dt = new Date(Number(p[0]), Number(p[1]) - 1, Number(p[2]));
      isSunday = dt.getDay() === 0;
    }
    var isHoliday = Boolean(holidayName) || isSunday;
    return {
      isHoliday: isHoliday,
      isSunday: isSunday,
      isCompanyHoliday: Boolean(holidayName),
      holidayName: holidayName || (isSunday ? 'วันอาทิตย์' : ''),
      rate: isHoliday ? 1 : 1.5
    };
  }

  function pad2(n) {
    return n < 10 ? '0' + n : String(n);
  }

  function initTime24Selects() {
    var hourOpts = '';
    for (var h = 0; h < 24; h++) {
      var hs = pad2(h);
      hourOpts += '<option value="' + hs + '">' + hs + '</option>';
    }
    var minOpts = '';
    for (var m = 0; m < 60; m++) {
      var ms = pad2(m);
      minOpts += '<option value="' + ms + '">' + ms + '</option>';
    }
    dom.inputStartHour.innerHTML = hourOpts;
    dom.inputEndHour.innerHTML = hourOpts;
    dom.inputStartMin.innerHTML = minOpts;
    dom.inputEndMin.innerHTML = minOpts;
    setStartTime('17:00');
    setEndTime('19:00');
  }

  function getStartTime() {
    return (dom.inputStartHour.value || '00') + ':' + (dom.inputStartMin.value || '00');
  }

  function getEndTime() {
    return (dom.inputEndHour.value || '00') + ':' + (dom.inputEndMin.value || '00');
  }

  function setStartTime(hhmm) {
    var parts = String(hhmm || '17:30').split(':');
    if (parts.length === 2) {
      dom.inputStartHour.value = parts[0];
      dom.inputStartMin.value = parts[1];
    }
  }

  function setEndTime(hhmm) {
    var parts = String(hhmm || '20:00').split(':');
    if (parts.length === 2) {
      dom.inputEndHour.value = parts[0];
      dom.inputEndMin.value = parts[1];
    }
  }

  function updateSubmitDateAndTimePreview() {
    var dateVal = dom.inputDate.value;
    var thaiDate = dateVal ? formatThaiDate(dateVal) : 'ยังไม่เลือกวันที่';
    dom.dateThaiBadge.textContent = thaiDate;

    // ไฮไลต์ปุ่มลัด วันนี้ / เมื่อวาน
    var todayStr = ymdOffset(0);
    var yestStr = ymdOffset(-1);
    dom.btnDateToday.classList.toggle('is-selected', dateVal === todayStr);
    dom.btnDateYesterday.classList.toggle('is-selected', dateVal === yestStr);

    var hInfo = getHolidayStatus(dateVal);

    if (hInfo.isCompanyHoliday) {
      // วันหยุดนักขัตฤกษ์ไม่อนุญาตให้ทำ OT (ผู้ใช้กำหนด 2026-11-27)
      dom.rateBanner.className = 'rate-banner is-blocked';
      dom.rateBanner.innerHTML =
        '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" aria-hidden="true"><circle cx="12" cy="12" r="10"></circle><line x1="4.93" y1="4.93" x2="19.07" y2="19.07"></line></svg>' +
        '<span>' +
        escapeHtml(thaiDate) +
        ' · ' +
        escapeHtml(hInfo.holidayName) +
        ' — <strong>วันหยุดนักขัตฤกษ์ ไม่อนุญาตให้ทำ OT</strong></span>';
    } else if (hInfo.isHoliday) {
      dom.rateBanner.className = 'rate-banner is-holiday';
      dom.rateBanner.innerHTML =
        '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" aria-hidden="true"><path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"></path><line x1="12" y1="9" x2="12" y2="13"></line><line x1="12" y1="17" x2="12.01" y2="17"></line></svg>' +
        '<span>' +
        escapeHtml(thaiDate) +
        ' · ' +
        escapeHtml(hInfo.holidayName) +
        ' — คิดอัตรา <strong>1 แรง</strong></span>';
    } else {
      dom.rateBanner.className = 'rate-banner is-normal';
      dom.rateBanner.innerHTML =
        '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><rect x="3" y="4" width="18" height="18" rx="2"></rect><path d="M16 2v4M8 2v4M3 10h18"></path></svg>' +
        '<span>' +
        escapeHtml(thaiDate) +
        ' · วันทำงานปกติ — คิดอัตรา <strong>1.5 แรง</strong></span>';
    }

    var startVal = getStartTime();
    var endVal = getEndTime();
    var calc = calcHoursLocal(startVal, endVal, hInfo.isSunday);
    dom.hoursPreviewLabel.textContent =
      'จำนวนชั่วโมง OT (' + startVal + '–' + endVal + ' น.' +
      (calc.lunch ? (hInfo.isSunday ? ' หักพักเที่ยง ' : ' หักพัก ') + calc.lunch + ' นาที' : '') + ')';
    if (calc.valid) {
      dom.hoursPreview.className = 'hours-preview is-valid';
      dom.hoursPreviewValue.textContent = calc.hoursText;
    } else {
      dom.hoursPreview.className = 'hours-preview is-error';
      dom.hoursPreviewValue.textContent = 'เวลาสิ้นสุดต้องมากกว่าเวลาเริ่มในวันเดียวกัน';
    }

    // ไฮไลต์ปุ่มเวลาลัดถ้าตรง
    var presetBtns = document.querySelectorAll('[data-time-preset]');
    var pair = startVal + ',' + endVal;
    for (var i = 0; i < presetBtns.length; i++) {
      presetBtns[i].classList.toggle('is-selected', presetBtns[i].getAttribute('data-time-preset') === pair);
      // ปุ่ม 08:00–17:00 แสดงเฉพาะวันอาทิตย์ (วันนักขัตฤกษ์ไม่อนุญาต OT)
      if (presetBtns[i].getAttribute('data-holiday-only')) {
        presetBtns[i].classList.toggle('hidden', !hInfo.isSunday || hInfo.isCompanyHoliday);
      }
    }
  }

  function updateReasonSelectionUi() {
    var val = dom.inputReason.value;
    dom.reasonCount.textContent = val.length + ' / 500';
    var btns = dom.reasonPresets.querySelectorAll('.reason-btn');
    for (var i = 0; i < btns.length; i++) {
      var r = btns[i].getAttribute('data-reason');
      btns[i].classList.toggle('is-selected', val.trim() === r || val.indexOf(r) === 0);
    }
  }

  function handleSubmitForm(evt) {
    evt.preventDefault();
    if (appState.isSubmitting) return;

    dom.submitError.classList.add('hidden');
    var dateVal = dom.inputDate.value;
    var startVal = getStartTime();
    var endVal = getEndTime();
    var reasonVal = dom.inputReason.value.trim();

    var dayInfo = getHolidayStatus(dateVal);
    var calc = calcHoursLocal(startVal, endVal, dayInfo.isSunday);
    if (!dateVal) {
      showFormError('กรุณาเลือกวันที่ทำ OT');
      return;
    }
    if (dayInfo.isCompanyHoliday) {
      showFormError('วันที่เลือกเป็นวันหยุดนักขัตฤกษ์ (' + dayInfo.holidayName + ') ไม่อนุญาตให้ทำ OT');
      return;
    }
    if (!calc.valid) {
      showFormError('เวลาสิ้นสุดต้องมากกว่าเวลาเริ่มในวันเดียวกัน (เฟส 1 ยังไม่รองรับ OT ข้ามเที่ยงคืน)');
      return;
    }
    if (!reasonVal) {
      showFormError('กรุณาเลือกหรือพิมพ์เหตุผลในการขออนุมัติทำ OT');
      return;
    }

    appState.isSubmitting = true;
    dom.btnSubmitOt.disabled = true;
    dom.btnSubmitOt.textContent = 'กำลังส่งคำขอ...';

    // ครั้งก่อนไม่ได้คำตอบ + ข้อมูลเดิมทุกช่อง → ใช้รหัสเดิม เซิร์ฟเวอร์จะคืนคำขอเดิมแทนการสร้างซ้ำ
    var submitSig = JSON.stringify([dateVal, startVal, endVal, reasonVal]);
    var unsure = appState.unsureSubmit;
    var clientRequestId = unsure && unsure.sig === submitSig ? unsure.id : makeUuid();
    api('submitRequest', {
      date: dateVal,
      start: startVal,
      end: endVal,
      reason: reasonVal,
      clientRequestId: clientRequestId
    }).then(function (res) {
      appState.isSubmitting = false;
      dom.btnSubmitOt.disabled = false;
      dom.btnSubmitOt.textContent = 'ส่งคำขอทำ OT';

      var submitCode = !res.ok && res.error && res.error.code;
      appState.unsureSubmit =
        submitCode === 'UNSURE' || submitCode === 'SERVER' ? { sig: submitSig, id: clientRequestId } : null;

      if (!res.ok) {
        showFormError((res.error && res.error.message) || 'ส่งคำขอไม่สำเร็จ');
        return;
      }

      var req = res.data.request;
      renderSuccessPanel(req);
      dom.submitFormPanel.classList.add('hidden');
      dom.submitSuccessPanel.classList.remove('hidden');
      showToast('ส่งคำขอ ' + req.id + ' เรียบร้อยแล้ว');
      refreshNavBadgeOnly();
    });
  }

  function showFormError(msg) {
    dom.submitError.textContent = msg;
    dom.submitError.classList.remove('hidden');
  }

  function renderSuccessPanel(req) {
    var rateText = req.rate === 1 ? '1 แรง (' + (req.holidayName || 'วันหยุด') + ')' : '1.5 แรง (วันปกติ)';
    dom.successSummary.innerHTML =
      '<div class="success-row"><span>รหัสคำขอ</span><strong class="num">' + escapeHtml(req.id) + '</strong></div>' +
      '<div class="success-row"><span>ผู้ขอ</span><strong style="white-space:pre-wrap">' + escapeHtml(req.name) + '</strong></div>' +
      '<div class="success-row"><span>วันที่</span><strong>' + escapeHtml(formatThaiDate(req.date)) + '</strong></div>' +
      '<div class="success-row"><span>เวลา</span><strong class="num">' + escapeHtml(req.start + ' – ' + req.end) + ' (' + escapeHtml(req.hoursText) + ')</strong></div>' +
      '<div class="success-row"><span>อัตราแรง</span><strong>' + escapeHtml(rateText) + '</strong></div>' +
      '<div class="success-row"><span>เหตุผล</span><strong>' + escapeHtml(req.reason) + '</strong></div>' +
      '<div class="success-row"><span>สถานะ</span><strong>' + escapeHtml(STATUS_META[req.status].label) + '</strong></div>';
  }

  /* ========================================================================
     7. View 2 — Requests List & Approvals
     ======================================================================== */
  function getTabsForCurrentUser(counts) {
    var c = counts || { pending: 0, pending_key: 0, keyed: 0, rejected: 0, mine: 0 };
    if (isEmployeeOnly()) {
      return [
        { id: 'mine', label: 'ทั้งหมดของฉัน', count: c.mine || 0 },
        { id: 'pending', label: 'รออนุมัติ', count: c.pending || 0 },
        { id: 'pending_key', label: 'รอคีย์เข้าระบบ', count: c.pending_key || 0 },
        { id: 'keyed', label: 'คีย์เข้าระบบแล้ว', count: c.keyed || 0 },
        { id: 'rejected', label: 'ไม่อนุมัติ', count: c.rejected || 0 }
      ];
    }
    return [
      { id: 'pending', label: 'รออนุมัติ', count: c.pending || 0 },
      { id: 'pending_key', label: 'รอคีย์เข้าระบบ', count: c.pending_key || 0 },
      { id: 'keyed', label: 'คีย์เข้าระบบแล้ว', count: c.keyed || 0 },
      { id: 'rejected', label: 'ไม่อนุมัติ', count: c.rejected || 0 },
      { id: 'mine', label: 'คำขอของฉัน', count: c.mine || 0 }
    ];
  }

  function renderListHeaderAndFilters(names) {
    var empOnly = isEmployeeOnly();
    if (empOnly) {
      dom.listHeading.textContent = 'คำขอของฉัน';
      dom.listSubheading.textContent = 'ติดตามสถานะคำขอ OT ของคุณทั้งหมด';
      dom.listScopeBadge.textContent = 'เฉพาะของฉัน';
    } else if (hasRole('manager')) {
      dom.listHeading.textContent = 'รายการ & อนุมัติ';
      dom.listSubheading.textContent = 'ตรวจสอบและอนุมัติคำขอ OT ของทั้งฝ่าย (ไม่มีปุ่มคีย์เข้าระบบ)';
      dom.listScopeBadge.textContent = 'เห็นทั้งฝ่าย';
    } else if (hasRole('coordinator')) {
      dom.listHeading.textContent = 'รายการ & ยืนยันคีย์ระบบ';
      dom.listSubheading.textContent = 'ยืนยันรายการที่ผ่านการอนุมัติแล้วเข้าระบบเงินเดือน';
      dom.listScopeBadge.textContent = 'เห็นทั้งฝ่าย';
    } else {
      dom.listHeading.textContent = 'รายการ & อนุมัติทีม';
      dom.listSubheading.textContent = 'อนุมัติขั้น 1 สำหรับลูกทีม และติดตามคำขอของคุณ';
      dom.listScopeBadge.textContent = 'ทีม ' + ((appState.me && appState.me.teamSize) || 0) + ' คน + ของฉัน';
    }

    // ซ่อนตัวกรองชื่อสำหรับ employee
    dom.filterName.classList.toggle('hidden', empOnly);
    dom.filterSelectRow.classList.toggle('is-single', empOnly);

    // เติมตัวเลือกเดือน (ใช้ช่วงเดือนที่มีข้อมูล)
    var currentMonthVal = appState.filterMonth;
    var monthOptions = ['', '2026-12', '2026-11', '2026-10'];
    dom.filterMonth.innerHTML = monthOptions
      .map(function (m) {
        return (
          '<option value="' +
          m +
          '"' +
          (m === currentMonthVal ? ' selected' : '') +
          '>' +
          (m ? formatMonthLabel(m) : 'ทุกเดือน') +
          '</option>'
        );
      })
      .join('');

    if (!empOnly) {
      var curName = appState.filterName;
      var html = '<option value="">ทุกคน (' + names.length + ')</option>';
      for (var i = 0; i < names.length; i++) {
        html +=
          '<option value="' +
          escapeHtml(names[i]) +
          '"' +
          (names[i] === curName ? ' selected' : '') +
          '>' +
          escapeHtml(names[i]) +
          '</option>';
      }
      dom.filterName.innerHTML = html;
    }
  }

  function renderTabs(counts) {
    var tabs = getTabsForCurrentUser(counts);
    dom.statusTabs.innerHTML = tabs
      .map(function (t) {
        var active = t.id === appState.activeTab;
        var wide = t.id === 'mine' ? ' is-wide' : '';
        var countText = t.count === null ? '…' : String(t.count);
        return (
          '<button type="button" role="tab" aria-selected="' +
          active +
          '" class="tab-btn' +
          (active ? ' is-active' : '') +
          wide +
          '" data-tab="' +
          t.id +
          '">' +
          '<span>' +
          escapeHtml(t.label) +
          '</span>' +
          '<span class="tab-count num">' +
          countText +
          '</span>' +
          '</button>'
        );
      })
      .join('');
  }

  function renderListSkeleton() {
    if (!appState.lastCounts) {
      renderTabs({ pending: null, pending_key: null, keyed: null, rejected: null, mine: null });
    }
    var cardSkel =
      '<div class="skeleton-card" aria-hidden="true">' +
      '<div class="skel-line is-sm"></div>' +
      '<div class="skel-line is-md"></div>' +
      '<div class="skel-line is-box"></div>' +
      '<div class="skel-line"></div>' +
      '</div>';
    dom.cardsList.innerHTML =
      '<div class="loading-banner" role="status" aria-live="polite">กำลังโหลดรายการ...</div>' +
      cardSkel +
      cardSkel +
      cardSkel;
  }

  function renderRequestCard(item) {
    var st = STATUS_META[item.status] || { label: item.status, icon: '' };
    var isBusy = Boolean(appState.busyIds[item.id]);
    var rateTag =
      item.rate === 1
        ? '<span class="rate-tag rate-1">1 แรง · ' + escapeHtml(item.holidayName || 'วันหยุด') + '</span>'
        : '<span class="rate-tag rate-15">1.5 แรง</span>';

    var flagsHtml = '';
    if (item.flags && item.flags.length > 0) {
      flagsHtml =
        '<div class="flags-row">' +
        item.flags
          .map(function (f) {
            var meta = FLAG_META[f] || { label: f, severity: 'warn', title: f };
            var critCls = meta.severity === 'critical' ? ' is-critical' : '';
            return (
              '<button type="button" class="flag-badge' +
              critCls +
              '" data-flag-info="' +
              escapeHtml(meta.label + ': ' + meta.title) +
              '" title="' +
              escapeHtml(meta.title) +
              '">' +
              '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" aria-hidden="true"><path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"></path><line x1="12" y1="9" x2="12" y2="13"></line><line x1="12" y1="17" x2="12.01" y2="17"></line></svg>' +
              escapeHtml(meta.label) +
              '</button>'
            );
          })
          .join('') +
        '</div>';
    }

    var trailParts = [];
    if (item.submittedAt) trailParts.push('ส่งเมื่อ ' + formatIsoShort(item.submittedAt));
    if (item.supApprovedBy) trailParts.push('Asst. Mgr: ' + item.supApprovedBy);
    if (item.mgrApprovedBy) trailParts.push('Manager: ' + item.mgrApprovedBy);
    if (item.keyedBy) trailParts.push('คีย์ระบบ: ' + item.keyedBy + (item.keyedAt ? ' (' + formatIsoShort(item.keyedAt) + ')' : ''));
    var trailHtml = trailParts.length
      ? '<div class="req-trail">' +
        trailParts
          .map(function (t) {
            return '<span>' + escapeHtml(t) + '</span>';
          })
          .join('') +
        '</div>'
      : '';

    var rejectHtml = item.note
      ? '<div class="reject-note"><strong>เหตุผลที่ไม่อนุมัติ:</strong> ' + escapeHtml(item.note) + '</div>'
      : '';

    // แสดงปุ่มตาม item.can เท่านั้น ไม่คิดสิทธิ์เอง
    var actions = [];
    var can = item.can || {};
    if (can.approve) {
      var approveLabel =
        hasRole('manager') && item.status === 'pending_sup'
          ? 'อนุมัติ (แทนขั้น 1 + ขั้น 2)'
          : 'อนุมัติ';
      actions.push(
        '<button type="button" class="btn btn-primary" data-action="approve" data-id="' +
          escapeHtml(item.id) +
          '" data-status="' +
          escapeHtml(item.status) +
          '"' +
          (isBusy ? ' disabled' : '') +
          '>' +
          (isBusy ? 'กำลังบันทึก...' : approveLabel) +
          '</button>'
      );
    }
    if (can.reject) {
      actions.push(
        '<button type="button" class="btn btn-danger-outline" data-action="reject" data-id="' +
          escapeHtml(item.id) +
          '" data-status="' +
          escapeHtml(item.status) +
          '" data-name="' +
          escapeHtml(item.name) +
          '"' +
          (isBusy ? ' disabled' : '') +
          '>ไม่อนุมัติ</button>'
      );
    }
    if (can.confirmKey) {
      actions.push(
        '<button type="button" class="btn btn-primary" data-action="confirmKey" data-id="' +
          escapeHtml(item.id) +
          '" data-status="' +
          escapeHtml(item.status) +
          '"' +
          (isBusy ? ' disabled' : '') +
          '>' +
          (isBusy ? 'กำลังยืนยัน...' : 'ยืนยันคีย์เข้าระบบ') +
          '</button>'
      );
    }
    var actionsHtml = actions.length ? '<div class="req-actions">' + actions.join('') + '</div>' : '';

    return (
      '<article class="req-card status-' +
      escapeHtml(item.status) +
      '">' +
      '<div class="req-top">' +
      '<span class="status-badge ' +
      escapeHtml(item.status) +
      '">' +
      st.icon +
      '<span>' +
      escapeHtml(st.label) +
      '</span></span>' +
      '<span class="req-id num">' +
      escapeHtml(item.id) +
      '</span>' +
      '</div>' +
      '<div class="req-person">' +
      '<h3 class="req-name">' +
      escapeHtml(item.name) +
      '</h3>' +
      rateTag +
      '</div>' +
      '<div class="req-time-box">' +
      '<span class="req-date-time num">' +
      escapeHtml(formatThaiDate(item.date)) +
      ' · ' +
      escapeHtml(item.start + '–' + item.end) +
      '</span>' +
      '<span class="req-hours num">' +
      escapeHtml(item.hoursText) +
      '</span>' +
      '</div>' +
      '<p class="req-reason">' +
      escapeHtml(item.reason) +
      '</p>' +
      flagsHtml +
      rejectHtml +
      trailHtml +
      actionsHtml +
      '</article>'
    );
  }

  function refreshList(opts) {
    var silent = opts && opts.silent;
    var seq = ++appState.listReqSeq;
    if (!silent) {
      renderListSkeleton();
    }
    api('listRequests', {
      tab: appState.activeTab,
      month: appState.filterMonth || null,
      q: appState.filterQuery,
      name: isEmployeeOnly() ? '' : appState.filterName
    }).then(function (res) {
      if (seq !== appState.listReqSeq) return;
      if (!res.ok) {
        if (res.error && res.error.code === 'AUTH') return;
        renderLoadError(dom.cardsList, (res.error && res.error.message) || 'โหลดรายการไม่สำเร็จ', function () {
          refreshList();
        });
        return;
      }
      var data = res.data;
      appState.lastCounts = data.counts;
      appState.lastItemsMap = {};
      (data.items || []).forEach(function (it) {
        appState.lastItemsMap[it.id] = it;
      });
      updateNavBadges(data.counts);
      renderListHeaderAndFilters(data.names || []);
      renderTabs(data.counts);
      syncFiltersUi();

      if (!data.items || data.items.length === 0) {
        dom.cardsList.innerHTML =
          '<div class="empty-state">' +
          '<svg width="36" height="36" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><rect x="3" y="4" width="18" height="16" rx="2"></rect><line x1="7" y1="9" x2="17" y2="9"></line><line x1="7" y1="13" x2="13" y2="13"></line></svg>' +
          '<p>ไม่มีรายการคำขอในแท็บนี้</p>' +
          '</div>';
      } else {
        dom.cardsList.innerHTML = data.items.map(renderRequestCard).join('');
      }
    });
  }

  function runCardAction(actionName, id, expectedStatus, rev) {
    if (appState.busyIds[id]) return;
    appState.busyIds[id] = true;
    refreshList({ silent: true });

    api(actionName, { id: id, rev: rev, expectedStatus: expectedStatus }).then(function (res) {
      delete appState.busyIds[id];
      if (!res.ok) {
        showToast((res.error && res.error.message) || 'ดำเนินการไม่สำเร็จ', true, res.error && res.error.code === 'UNSURE' ? 10000 : 0);
        refreshList({ silent: true });
        return;
      }
      var updated = res.data.request;
      var newLabel = (STATUS_META[updated.status] && STATUS_META[updated.status].label) || updated.status;
      showToast('อัปเดต ' + updated.id + ' → ' + newLabel);
      refreshList({ silent: true });
    });
  }

  function syncFiltersUi() {
    var activeCount = 0;
    if (appState.filterQuery.trim()) activeCount += 1;
    if (appState.filterMonth) activeCount += 1;
    if (!isEmployeeOnly() && appState.filterName) activeCount += 1;

    dom.filterActiveDot.textContent = String(activeCount);
    dom.filterActiveDot.classList.toggle('hidden', activeCount === 0);
    dom.btnClearFilters.classList.toggle('hidden', activeCount === 0);
    dom.btnToggleFilters.setAttribute('aria-expanded', appState.filtersOpenMobile ? 'true' : 'false');
    dom.filtersPanel.classList.toggle('is-collapsed-mobile', !appState.filtersOpenMobile);
  }

  /* ========================================================================
     8. Confirm Modal (Approve / Confirm Key) & Reject Modal
     ======================================================================== */
  function openConfirmModal(actionName, id, expectedStatus) {
    var item = appState.lastItemsMap[id];
    // rev จับตอนเปิดหน้าต่าง = รายการที่ผู้กดเห็นจริง (API v7 ใช้กันบันทึกผิดแถว)
    appState.pendingConfirm = { actionName: actionName, id: id, rev: item && item.rev, expectedStatus: expectedStatus };

    if (actionName === 'confirmKey') {
      dom.confirmModalTitle.textContent = 'ยืนยันคีย์ OT เข้าระบบ?';
      dom.confirmModalSub.textContent = 'ตรวจสอบข้อมูลให้ถูกต้องก่อนยืนยันการคีย์เข้าระบบ';
      dom.btnOkConfirm.textContent = 'ยืนยันคีย์เข้าระบบ';
    } else {
      var isMgrDirect = hasRole('manager') && expectedStatus === 'pending_sup';
      dom.confirmModalTitle.textContent = isMgrDirect ? 'ยืนยันอนุมัติ (แทนขั้น 1 + ขั้น 2)?' : 'ยืนยันอนุมัติคำขอ OT?';
      dom.confirmModalSub.textContent = 'ตรวจสอบวัน เวลา และชั่วโมงของคำขอก่อนกดยืนยัน';
      dom.btnOkConfirm.textContent = 'ยืนยันอนุมัติ';
    }

    if (item) {
      var rateLabel = item.rate === 1 ? '1 แรง (' + (item.holidayName || 'วันหยุด') + ')' : '1.5 แรง';
      dom.confirmModalSummary.innerHTML =
        '<div class="success-row"><span>รหัส</span><strong class="num">' + escapeHtml(item.id) + '</strong></div>' +
        '<div class="success-row"><span>พนักงาน</span><strong style="white-space:pre-wrap">' + escapeHtml(item.name) + '</strong></div>' +
        '<div class="success-row"><span>วันที่</span><strong>' + escapeHtml(formatThaiDate(item.date)) + '</strong></div>' +
        '<div class="success-row"><span>เวลา</span><strong class="num">' + escapeHtml(item.start + '–' + item.end) + ' (' + escapeHtml(item.hoursText) + ')</strong></div>' +
        '<div class="success-row"><span>อัตราแรง</span><strong>' + escapeHtml(rateLabel) + '</strong></div>';
    } else {
      dom.confirmModalSummary.innerHTML = '<div class="success-row"><span>รหัสคำขอ</span><strong class="num">' + escapeHtml(id) + '</strong></div>';
    }

    dom.confirmModal.classList.remove('hidden');
  }

  function closeConfirmModal() {
    appState.pendingConfirm = null;
    dom.confirmModal.classList.add('hidden');
  }

  function executePendingConfirm() {
    if (!appState.pendingConfirm) return;
    var info = appState.pendingConfirm;
    closeConfirmModal();
    runCardAction(info.actionName, info.id, info.expectedStatus, info.rev);
  }

  function openRejectModal(id, expectedStatus, employeeName) {
    var item = appState.lastItemsMap[id];
    appState.pendingReject = { id: id, rev: item && item.rev, expectedStatus: expectedStatus };
    dom.rejectModalSub.textContent = 'รายการ ' + id + ' · ' + employeeName;
    dom.rejectNoteInput.value = '';
    dom.rejectNoteCount.textContent = '0 / 300';
    dom.rejectModalError.classList.add('hidden');
    dom.btnConfirmReject.disabled = true;
    dom.rejectModal.classList.remove('hidden');
    dom.rejectNoteInput.focus();
  }

  function closeRejectModal() {
    appState.pendingReject = null;
    dom.rejectModal.classList.add('hidden');
  }

  function confirmReject() {
    if (!appState.pendingReject) return;
    var note = dom.rejectNoteInput.value.trim();
    if (!note) {
      dom.rejectModalError.textContent = 'กรุณาพิมพ์เหตุผลที่ไม่อนุมัติ';
      dom.rejectModalError.classList.remove('hidden');
      return;
    }

    var info = appState.pendingReject;
    dom.btnConfirmReject.disabled = true;
    dom.btnConfirmReject.textContent = 'กำลังบันทึก...';

    api('reject', {
      id: info.id,
      rev: info.rev,
      expectedStatus: info.expectedStatus,
      note: note
    }).then(function (res) {
      dom.btnConfirmReject.textContent = 'ยืนยันไม่อนุมัติ';
      if (!res.ok && res.error && (res.error.code === 'CONFLICT' || res.error.code === 'UNSURE')) {
        closeRejectModal();               // ข้อมูลเปลี่ยนไปแล้ว/ไม่รู้ผล ต้องดูรายการใหม่ก่อนกดอีกครั้ง
        showToast(res.error.message, true, res.error.code === 'UNSURE' ? 10000 : 0);
        refreshList({ silent: true });
        return;
      }
      if (!res.ok) {
        dom.btnConfirmReject.disabled = false;
        dom.rejectModalError.textContent = (res.error && res.error.message) || 'บันทึกไม่สำเร็จ';
        dom.rejectModalError.classList.remove('hidden');
        return;
      }
      closeRejectModal();
      showToast('ไม่อนุมัติรายการ ' + info.id + ' แล้ว (ย้ายไปแท็บไม่อนุมัติ)');
      refreshList();
    });
  }

  /* ========================================================================
     9. View 3 — Monthly Summary & CSV Export
     ======================================================================== */
  function renderSummarySkeleton() {
    var kpiSkel =
      '<div class="kpi-card" aria-hidden="true"><div class="skel-line is-sm"></div><div class="skel-line is-md" style="margin-top:8px"></div></div>';
    dom.kpiGrid.innerHTML = kpiSkel + kpiSkel + kpiSkel + kpiSkel;
    dom.peopleCards.innerHTML = '<div class="loading-banner" role="status">กำลังโหลดสรุปรายเดือน...</div>';
    dom.peopleTableBody.innerHTML = '<tr><td colspan="6" style="text-align:center;color:var(--text-muted)">กำลังโหลดสรุปรายเดือน...</td></tr>';
  }

  function refreshSummary() {
    var seq = ++appState.summaryReqSeq;
    renderSummarySkeleton();
    api('summary', { month: appState.summaryMonth || undefined }).then(function (res) {
      if (seq !== appState.summaryReqSeq) return;
      if (!res.ok) {
        if (res.error && res.error.code === 'AUTH') return;
        var sumMsg = (res.error && res.error.message) || 'โหลดสรุปไม่สำเร็จ';
        dom.kpiGrid.innerHTML = '';
        renderLoadError(dom.peopleCards, sumMsg, refreshSummary);
        dom.peopleTableBody.innerHTML = '<tr><td colspan="6"></td></tr>';
        renderLoadError(dom.peopleTableBody.querySelector('td'), sumMsg, refreshSummary);
        return;
      }
      var data = res.data;
      appState.summaryMonth = data.month;
      appState.lastSummary = data;

      var scopeText = isEmployeeOnly()
        ? 'แสดงเฉพาะยอด OT ของคุณ'
        : hasRole('manager') || hasRole('coordinator')
        ? 'แสดงยอด OT รวมทั้งฝ่าย'
        : 'แสดงยอด OT ของทีมคุณและของคุณ';
      dom.summaryScopeText.textContent = scopeText;

      dom.summaryMonthSelect.innerHTML = (data.months || [])
        .map(function (m) {
          return (
            '<option value="' +
            escapeHtml(m) +
            '"' +
            (m === data.month ? ' selected' : '') +
            '>' +
            escapeHtml(formatMonthLabel(m)) +
            '</option>'
          );
        })
        .join('');

      var c = data.cards;
      dom.kpiGrid.innerHTML =
        '<div class="kpi-card kpi-main">' +
        '<div class="kpi-label">ชั่วโมงรวม</div>' +
        '<div class="kpi-value num">' + escapeHtml(formatHoursFromDecimal(c.totalHours)) + '</div>' +
        '<div class="kpi-sub num">รวม ' + c.totalHours.toFixed(2).replace(/\.00$/, '') + ' ชม.</div>' +
        '</div>' +
        '<div class="kpi-card kpi-15">' +
        '<div class="kpi-label">อัตรา 1.5 แรง (วันปกติ)</div>' +
        '<div class="kpi-value num">' + escapeHtml(formatHoursFromDecimal(c.h15)) + '</div>' +
        '<div class="kpi-sub num">' + c.h15.toFixed(2).replace(/\.00$/, '') + ' ชม.</div>' +
        '</div>' +
        '<div class="kpi-card kpi-1">' +
        '<div class="kpi-label">อัตรา 1 แรง (วันอาทิตย์/หยุด)</div>' +
        '<div class="kpi-value num">' + escapeHtml(formatHoursFromDecimal(c.h1)) + '</div>' +
        '<div class="kpi-sub num">' + c.h1.toFixed(2).replace(/\.00$/, '') + ' ชม.</div>' +
        '</div>' +
        '<div class="kpi-card kpi-pending">' +
        '<div class="kpi-label">รอดำเนินการ</div>' +
        '<div class="kpi-value num">' + c.pendingCount + ' รายการ</div>' +
        '<div class="kpi-sub num">คีย์แล้ว ' + escapeHtml(formatHoursFromDecimal(c.keyedHours)) + '</div>' +
        '</div>';

      var people = data.people || [];
      if (people.length === 0) {
        dom.peopleCards.innerHTML = '<div class="empty-state"><p>ไม่มีข้อมูล OT ในเดือนนี้</p></div>';
        dom.peopleTableBody.innerHTML = '<tr><td colspan="6" style="text-align:center;color:var(--text-muted)">ไม่มีข้อมูล OT ในเดือนนี้</td></tr>';
        return;
      }

      dom.peopleCards.innerHTML = people
        .map(function (p) {
          var pct = p.hours > 0 ? Math.min(100, Math.round((p.keyedHours / p.hours) * 100)) : 0;
          var fillCls = pct >= 100 ? ' is-done' : pct === 0 ? ' is-zero' : '';
          var pendingHrs = Math.max(0, Math.round((p.hours - p.keyedHours) * 100) / 100);
          return (
            '<div class="person-card">' +
            '<div class="person-card-head">' +
            '<span class="person-card-name">' + escapeHtml(p.name) + '</span>' +
            '<span class="person-card-total num">' + escapeHtml(formatHoursFromDecimal(p.hours)) + '</span>' +
            '</div>' +
            '<div class="person-metrics num">' +
            '<div><span>จำนวน</span><strong>' + p.count + ' ครั้ง</strong></div>' +
            '<div><span>1.5 แรง</span><strong>' + p.h15 + ' ชม.</strong></div>' +
            '<div><span>1 แรง</span><strong>' + p.h1 + ' ชม.</strong></div>' +
            '<div><span>คีย์แล้ว</span><strong>' + p.keyedHours + ' ชม.</strong></div>' +
            '</div>' +
            '<div class="progress-wrap">' +
            '<div class="progress-head num"><span>คีย์เข้าระบบแล้ว ' + pct + '%</span><strong>' + (pendingHrs > 0 ? 'ค้าง ' + pendingHrs + ' ชม.' : 'ครบแล้ว') + '</strong></div>' +
            '<div class="progress-track" role="progressbar" aria-valuenow="' + pct + '" aria-valuemin="0" aria-valuemax="100">' +
            '<div class="progress-fill' + fillCls + '" style="width:' + pct + '%"></div>' +
            '</div>' +
            '</div>' +
            '</div>'
          );
        })
        .join('');

      dom.peopleTableBody.innerHTML = people
        .map(function (p) {
          var pct = p.hours > 0 ? Math.min(100, Math.round((p.keyedHours / p.hours) * 100)) : 0;
          var fillCls = pct >= 100 ? ' is-done' : pct === 0 ? ' is-zero' : '';
          return (
            '<tr>' +
            '<td style="white-space:pre-wrap;font-weight:600">' + escapeHtml(p.name) + '</td>' +
            '<td class="is-num num">' + p.count + '</td>' +
            '<td class="is-num num" style="font-weight:700">' + escapeHtml(formatHoursFromDecimal(p.hours)) + '</td>' +
            '<td class="is-num num">' + p.h15 + ' ชม.</td>' +
            '<td class="is-num num">' + p.h1 + ' ชม.</td>' +
            '<td class="is-num num">' +
            '<div class="table-progress">' +
            '<span>' + p.keyedHours + ' ชม. (' + pct + '%)</span>' +
            '<div class="progress-track"><div class="progress-fill' + fillCls + '" style="width:' + pct + '%"></div></div>' +
            '</div>' +
            '</td>' +
            '</tr>'
          );
        })
        .join('');
    });
  }

  function exportSummaryCsv() {
    if (!appState.lastSummary || !appState.lastSummary.people || appState.lastSummary.people.length === 0) {
      showToast('ไม่มีข้อมูลสำหรับส่งออกในเดือนนี้', true);
      return;
    }
    var rows = [
      ['เดือน', 'ชื่อ นามสกุล', 'จำนวนครั้ง', 'ชั่วโมงรวม', '1.5 แรง (ชม.)', '1 แรง (ชม.)', 'คีย์เข้าระบบแล้ว (ชม.)']
    ];
    appState.lastSummary.people.forEach(function (p) {
      rows.push([
        appState.lastSummary.month,
        p.name,
        String(p.count),
        String(p.hours),
        String(p.h15),
        String(p.h1),
        String(p.keyedHours)
      ]);
    });

    var csv = rows
      .map(function (cols) {
        return cols
          .map(function (cell) {
            return '"' + String(cell).replace(/"/g, '""') + '"';
          })
          .join(',');
      })
      .join('\r\n');

    // ใส่ UTF-8 BOM เพื่อให้เปิดใน Excel ภาษาไทยไม่เพี้ยน
    var blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8;' });
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url;
    a.download = 'OT_Summary_' + appState.lastSummary.month + '.csv';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(function () {
      URL.revokeObjectURL(url);
    }, 500);
    showToast('ดาวน์โหลดไฟล์ CSV เดือน ' + formatMonthLabel(appState.lastSummary.month) + ' แล้ว');
  }

  /* ========================================================================
     10. Event Wiring & Init
     ======================================================================== */
  function bindEvents() {
    // Theme toggle
    dom.btnThemeToggle.addEventListener('click', function () {
      var cur = document.documentElement.getAttribute('data-theme');
      applyTheme(cur === 'dark' ? 'light' : 'dark');
    });

    dom.btnSignOut.addEventListener('click', signOut);

    // Prototype toolbar
    dom.protoRoleSelect.addEventListener('change', function () {
      global.OT_MOCK.setRole(dom.protoRoleSelect.value);
      appState.isLoggedIn = true;
      appState.simulateLine = false;
      dom.btnSimLine.classList.remove('is-active');
      loadSession();
      showToast('สลับสิทธิ์เป็น: ' + global.OT_MOCK.USERS[dom.protoRoleSelect.value].label);
    });

    dom.btnToggleLogin.addEventListener('click', function () {
      appState.isLoggedIn = !appState.isLoggedIn;
      if (!appState.isLoggedIn) {
        renderAuthVisibility();
      } else {
        appState.simulateLine = false;
        renderAuthVisibility();
        setView(appState.activeView);
      }
    });

    dom.btnSimLine.addEventListener('click', function () {
      appState.simulateLine = !appState.simulateLine;
      if (appState.simulateLine) {
        appState.isLoggedIn = false;
      }
      renderAuthVisibility();
      renderLoginView();
    });

    dom.btnResetMock.addEventListener('click', function () {
      global.OT_MOCK.reset();
      appState.filterMonth = '';
      appState.filterName = '';
      appState.filterQuery = '';
      appState.summaryMonth = '';
      loadSession();
      showToast('รีเซ็ตข้อมูลปลอมกลับค่าตั้งต้นแล้ว');
    });

    // Login screen buttons
    dom.btnGoogleSignIn.addEventListener('click', function () {
      appState.isLoggedIn = true;
      loadSession();
      showToast('เข้าสู่ระบบเรียบร้อย (โหมด Prototype)');
    });

    dom.btnCopyUrl.addEventListener('click', function () {
      var url = buildExternalBrowserUrl();
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(url).then(function () {
          showToast('คัดลอกลิงก์แล้ว วางใน Chrome หรือ Safari ได้เลย');
        });
      } else {
        showToast('คัดลอกลิงก์จากแถบที่อยู่แล้วเปิดใน Chrome/Safari');
      }
    });

    var quickRoleBtns = document.querySelectorAll('[data-quick-role]');
    for (var q = 0; q < quickRoleBtns.length; q++) {
      quickRoleBtns[q].addEventListener('click', function (evt) {
        var rKey = evt.currentTarget.getAttribute('data-quick-role');
        dom.protoRoleSelect.value = rKey;
        global.OT_MOCK.setRole(rKey);
        appState.isLoggedIn = true;
        appState.simulateLine = false;
        loadSession();
      });
    }

    // Navigation (desktop + mobile + coming soon back button)
    document.addEventListener('click', function (evt) {
      var navBtn = evt.target.closest('[data-nav]');
      if (navBtn) {
        setView(navBtn.getAttribute('data-nav'));
      }
    });

    // Submit OT form interactions
    dom.inputDate.addEventListener('change', updateSubmitDateAndTimePreview);
    document.querySelector('.date-shortcuts').addEventListener('click', function (evt) {
      var btn = evt.target.closest('[data-date-offset]');
      if (!btn) return;
      dom.inputDate.value = ymdOffset(Number(btn.getAttribute('data-date-offset')));
      updateSubmitDateAndTimePreview();
    });
    dom.inputStartHour.addEventListener('change', updateSubmitDateAndTimePreview);
    dom.inputStartMin.addEventListener('change', updateSubmitDateAndTimePreview);
    dom.inputEndHour.addEventListener('change', updateSubmitDateAndTimePreview);
    dom.inputEndMin.addEventListener('change', updateSubmitDateAndTimePreview);

    document.querySelector('.quick-times').addEventListener('click', function (evt) {
      var btn = evt.target.closest('[data-time-preset]');
      if (!btn) return;
      var parts = btn.getAttribute('data-time-preset').split(',');
      setStartTime(parts[0]);
      setEndTime(parts[1]);
      updateSubmitDateAndTimePreview();
    });

    dom.reasonPresets.addEventListener('click', function (evt) {
      var btn = evt.target.closest('[data-reason]');
      if (!btn) return;
      dom.inputReason.value = btn.getAttribute('data-reason');
      updateReasonSelectionUi();
    });

    dom.inputReason.addEventListener('input', updateReasonSelectionUi);
    dom.otForm.addEventListener('submit', handleSubmitForm);

    dom.btnSubmitAnother.addEventListener('click', function () {
      dom.inputReason.value = '';
      updateReasonSelectionUi();
      dom.submitError.classList.add('hidden');
      dom.submitSuccessPanel.classList.add('hidden');
      dom.submitFormPanel.classList.remove('hidden');
    });

    dom.btnGoToList.addEventListener('click', function () {
      appState.activeTab = isEmployeeOnly() ? 'pending' : 'pending';
      setView('list');
    });

    // List tabs & filters
    dom.statusTabs.addEventListener('click', function (evt) {
      var tabBtn = evt.target.closest('[data-tab]');
      if (!tabBtn) return;
      appState.activeTab = tabBtn.getAttribute('data-tab');
      // แท็บรอใช้ค่าเริ่มต้นทุกเดือนตาม API_CONTRACT
      if (appState.activeTab === 'pending' || appState.activeTab === 'pending_key') {
        appState.filterMonth = '';
      }
      refreshList();
    });

    dom.btnToggleFilters.addEventListener('click', function () {
      appState.filtersOpenMobile = !appState.filtersOpenMobile;
      syncFiltersUi();
    });

    dom.btnClearFilters.addEventListener('click', function () {
      appState.filterQuery = '';
      appState.filterMonth = '';
      appState.filterName = '';
      dom.filterSearch.value = '';
      dom.filterMonth.value = '';
      dom.filterName.value = '';
      syncFiltersUi();
      refreshList();
    });

    dom.filterSearch.addEventListener('input', function () {
      appState.filterQuery = dom.filterSearch.value;
      syncFiltersUi();
      refreshList();
    });

    dom.filterMonth.addEventListener('change', function () {
      appState.filterMonth = dom.filterMonth.value;
      syncFiltersUi();
      refreshList();
    });

    dom.filterName.addEventListener('change', function () {
      appState.filterName = dom.filterName.value;
      syncFiltersUi();
      refreshList();
    });

    // Card actions (Approve / Reject / Confirm Key) + Flag info tap
    dom.cardsList.addEventListener('click', function (evt) {
      var flagBtn = evt.target.closest('[data-flag-info]');
      if (flagBtn) {
        showToast(flagBtn.getAttribute('data-flag-info'));
        return;
      }
      var btn = evt.target.closest('[data-action]');
      if (!btn || btn.disabled) return;
      var action = btn.getAttribute('data-action');
      var id = btn.getAttribute('data-id');
      var status = btn.getAttribute('data-status');
      if (action === 'approve' || action === 'confirmKey') {
        openConfirmModal(action, id, status);
      } else if (action === 'reject') {
        openRejectModal(id, status, btn.getAttribute('data-name') || '');
      }
    });

    // Confirm modal
    dom.btnCancelConfirm.addEventListener('click', closeConfirmModal);
    dom.btnOkConfirm.addEventListener('click', executePendingConfirm);
    dom.confirmModal.addEventListener('click', function (evt) {
      if (evt.target === dom.confirmModal) closeConfirmModal();
    });

    // Reject modal
    dom.rejectNoteInput.addEventListener('input', function () {
      var val = dom.rejectNoteInput.value;
      dom.rejectNoteCount.textContent = val.length + ' / 300';
      dom.btnConfirmReject.disabled = val.trim().length === 0;
      dom.rejectModalError.classList.add('hidden');
    });

    dom.btnCancelReject.addEventListener('click', closeRejectModal);
    dom.btnConfirmReject.addEventListener('click', confirmReject);
    dom.rejectModal.addEventListener('click', function (evt) {
      if (evt.target === dom.rejectModal) closeRejectModal();
    });

    // Summary
    dom.summaryMonthSelect.addEventListener('change', function () {
      appState.summaryMonth = dom.summaryMonthSelect.value;
      refreshSummary();
    });
    dom.btnExportCsv.addEventListener('click', exportSummaryCsv);
  }

  function cacheDom() {
    var ids = [
      'protoBar', 'protoRoleSelect', 'btnToggleLogin', 'btnSimLine', 'btnResetMock',
      'brandTitle', 'brandSubtitle', 'headerUserChip', 'headerUserName', 'headerUserRole',
      'mobileUserBar', 'mobileUserName', 'mobileUserRole',
      'btnThemeToggle', 'iconSun', 'iconMoon',
      'desktopNav', 'desktopListLabel', 'desktopPendingBadge',
      'bottomNav', 'mobileListLabel', 'mobilePendingBadge',
      'viewLogin', 'lineBanner', 'lineExternalLink', 'btnCopyUrl', 'googleLoginBlock', 'btnGoogleSignIn', 'protoLoginBox',
      'loginError', 'gisButtonHost', 'btnSignOut',
      'appMain', 'viewSubmit', 'viewList', 'viewSummary', 'viewLeave',
      'submitFormPanel', 'submitSuccessPanel', 'submitUserName', 'submitUserRole',
      'otForm', 'inputDate', 'dateThaiBadge', 'btnDateToday', 'btnDateYesterday', 'rateBanner',
      'inputStartHour', 'inputStartMin', 'inputEndHour', 'inputEndMin',
      'hoursPreview', 'hoursPreviewLabel', 'hoursPreviewValue',
      'reasonPresets', 'inputReason', 'reasonCount', 'submitError', 'btnSubmitOt',
      'successSummary', 'btnSubmitAnother', 'btnGoToList',
      'listHeading', 'listSubheading', 'listScopeBadge', 'statusTabs',
      'btnToggleFilters', 'filterActiveDot', 'btnClearFilters', 'filtersPanel',
      'filterSearch', 'filterSelectRow', 'filterMonth', 'filterName', 'cardsList',
      'summaryScopeText', 'summaryMonthSelect', 'btnExportCsv', 'kpiGrid', 'peopleCards', 'peopleTableWrap', 'peopleTableBody',
      'confirmModal', 'confirmModalTitle', 'confirmModalSub', 'confirmModalSummary', 'btnCancelConfirm', 'btnOkConfirm',
      'rejectModal', 'rejectModalSub', 'rejectNoteInput', 'rejectNoteCount', 'rejectModalError', 'btnCancelReject', 'btnConfirmReject',
      'toastStack'
    ];
    for (var i = 0; i < ids.length; i++) {
      dom[ids[i]] = document.getElementById(ids[i]);
    }
  }

  function init() {
    // ทดสอบในเครื่องเท่านั้น: ให้เรียก api() จาก console ได้ (ไม่มีผลบน GitHub Pages)
    if (IS_LOCAL) global.OT_DEV_API = api;
    cacheDom();
    dom.brandTitle.textContent = CONFIG.APP_TITLE;
    dom.brandSubtitle.textContent = CONFIG.APP_SUBTITLE;

    if (CONFIG.MODE !== 'prototype') {
      dom.protoBar.classList.add('hidden');
    } else {
      // PROTO_ROLES: จำกัดสิทธิ์ที่สลับได้ในลิงก์ทดลองแต่ละชุด (เช่น ชุดทีม / ชุด Manager)
      var allowed = Array.isArray(CONFIG.PROTO_ROLES) && CONFIG.PROTO_ROLES.length ? CONFIG.PROTO_ROLES : null;
      if (allowed) {
        var opts = dom.protoRoleSelect.querySelectorAll('option');
        for (var oi = 0; oi < opts.length; oi++) {
          if (allowed.indexOf(opts[oi].value) === -1) opts[oi].parentNode.removeChild(opts[oi]);
        }
        var qBtns = document.querySelectorAll('[data-quick-role]');
        for (var qi = 0; qi < qBtns.length; qi++) {
          qBtns[qi].classList.toggle('hidden', allowed.indexOf(qBtns[qi].getAttribute('data-quick-role')) === -1);
        }
        if (allowed.indexOf(global.OT_MOCK.getRole()) === -1) global.OT_MOCK.setRole(allowed[0]);
      }
      dom.protoRoleSelect.value = global.OT_MOCK.getRole();
    }

    initTheme();
    initTime24Selects();
    dom.inputDate.value = todayYmd();
    bindEvents();

    // แสดงโครงโหลดเบื้องต้นระหว่างรอข้อมูลครั้งแรก (ไม่ให้หน้าว่าง)
    renderListSkeleton();

    // ถ้าเปิดใน LINE จริง ให้พาไปหน้าล็อกอินพร้อมแถบเตือนทันที
    if (isLineBrowser()) {
      appState.isLoggedIn = false;
      renderAuthVisibility();
      return;
    }

    if (appState.isLoggedIn) {
      loadSession();
    } else {
      renderAuthVisibility();
    }
    if (isLive()) initGis();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})(window);
