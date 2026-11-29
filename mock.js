/**
 * OT Portal v2 — ข้อมูลปลอมและ Mock API สำหรับโหมด Prototype
 *
 * หมายเหตุ:
 * - ชื่อพนักงาน อีเมล และรายการ OT ทั้งหมดในไฟล์นี้เป็นข้อมูลสมมติ 100%
 * - โครงสร้าง Request และผลตอบกลับตรงตาม docs/API_CONTRACT.md ข้อ 3–6
 * - หน้าเว็บทุกส่วนเรียกข้อมูลผ่าน api(action, params) เพียงจุดเดียว
 */
(function (global) {
  'use strict';

  var STORAGE_KEY = 'ot_portal_v2_mock_state_v1';

  // เรียงตามความถี่ในข้อมูลจริง (ตรงกับ REASONS ใน api/Code.gs)
  var DEFAULT_REASONS = [
    'จ่ายงานให้รถ',
    'เปิด-ปิด เที่ยววิ่ง',
    'เคลียร์เอกสารตกค้าง',
    'เช็คสถานะรถ / ติดตามรถ',
    'อัพเดทสถานะรถให้ลูกค้า',
    'จัดแผนงานประจำวัน',
    'รายงานสถานะรถให้ลูกค้า',
    'เช็ครถใน Digital Form'
  ];

  var HOLIDAYS = [
    { date: '2026-10-13', name: 'วันนวมินทรมหาราช' },
    { date: '2026-10-23', name: 'วันปิยมหาราช' },
    { date: '2026-12-05', name: 'วันพ่อแห่งชาติ' },
    { date: '2026-12-10', name: 'วันรัฐธรรมนูญ' },
    { date: '2026-12-31', name: 'วันสิ้นปี' }
  ];

  // รายชื่อสมมติ (สังเกต: สมชาย  มั่นคง มีเว้นวรรค 2 ช่อง เพื่อทดสอบการไม่ยุบช่องว่างตาม API_CONTRACT)
  var MOCK_USERS = {
    employee: {
      roleKey: 'employee',
      label: 'พนักงาน (Employee)',
      name: 'สมชาย  มั่นคง',
      email: 'somchai.demo@example.com',
      dept: 'Import&Export',
      roles: ['employee'],
      supervisor: 'วิภาดา สายชล',
      teamSize: 0
    },
    supervisor: {
      roleKey: 'supervisor',
      label: 'Assistant Manager',
      name: 'วิภาดา สายชล',
      email: 'wipada.demo@example.com',
      dept: 'Import&Export',
      roles: ['employee', 'supervisor'],
      supervisor: 'กิตติพงษ์ รุ่งเรือง',
      teamSize: 3,
      teamMembers: ['สมชาย  มั่นคง', 'ปรีชา แสนดี', 'อรุณี ทองคำ']
    },
    manager: {
      roleKey: 'manager',
      label: 'Manager',
      name: 'กิตติพงษ์ รุ่งเรือง',
      email: 'kittipong.demo@example.com',
      dept: 'Import&Export',
      roles: ['employee', 'manager'],
      supervisor: '',
      teamSize: 7
    },
    coordinator: {
      roleKey: 'coordinator',
      label: 'ผู้ประสานงาน (Coordinator)',
      name: 'ณัฐธิดา สุขสันต์',
      email: 'natthida.demo@example.com',
      dept: 'Import&Export',
      roles: ['employee', 'coordinator'],
      supervisor: 'กิตติพงษ์ รุ่งเรือง',
      teamSize: 0
    }
  };

  var TEAM_BY_SUPERVISOR = {
    'วิภาดา สายชล': ['สมชาย  มั่นคง', 'ปรีชา แสนดี', 'อรุณี ทองคำ'],
    'ธนกร พิทักษ์': ['มานพ เจริญใจ', 'สุนิสา ล้อมวงศ์']
  };

  function pad2(n) {
    return n < 10 ? '0' + n : String(n);
  }

  function formatBangkokISO(d) {
    var date = d instanceof Date ? d : new Date();
    return (
      date.getFullYear() +
      '-' +
      pad2(date.getMonth() + 1) +
      '-' +
      pad2(date.getDate()) +
      'T' +
      pad2(date.getHours()) +
      ':' +
      pad2(date.getMinutes()) +
      '+07:00'
    );
  }

  function parseMinutes(hhmm) {
    if (!hhmm || typeof hhmm !== 'string') return NaN;
    var parts = hhmm.split(':');
    if (parts.length !== 2) return NaN;
    var h = Number(parts[0]);
    var m = Number(parts[1]);
    if (isNaN(h) || isNaN(m) || h < 0 || h > 23 || m < 0 || m > 59) return NaN;
    return h * 60 + m;
  }

  // กฎเวลาพัก (ตรงกับ API workMinutes_): วันอาทิตย์หักเวลาที่ทับ 12:00–13:00 · วันปกติ รวม ≥ 2 ชม. 30 นาที หัก 30 นาที
  function calcHours(start, end, isSunday) {
    var s = parseMinutes(start);
    var e = parseMinutes(end);
    if (isNaN(s) || isNaN(e) || e <= s) {
      return { valid: false, minutes: 0, hours: 0, hoursText: '' };
    }
    var lunch = isSunday ? Math.max(0, Math.min(e, 780) - Math.max(s, 720)) : e - s >= 150 ? 30 : 0;
    var diff = e - s - lunch;
    var h = Math.floor(diff / 60);
    var m = diff % 60;
    var hours = Math.round((diff / 60) * 100) / 100;
    var text = '';
    if (h > 0 && m > 0) {
      text = h + ' ชม. ' + m + ' นาที';
    } else if (h > 0) {
      text = h + ' ชม.';
    } else {
      text = m + ' นาที';
    }
    return { valid: true, minutes: diff, hours: hours, hoursText: text };
  }

  function getHolidayInfo(dateStr) {
    if (!dateStr) return { isHoliday: false, isSunday: false, holidayName: '', rate: 1.5 };
    var holiday = null;
    for (var i = 0; i < HOLIDAYS.length; i++) {
      if (HOLIDAYS[i].date === dateStr) {
        holiday = HOLIDAYS[i];
        break;
      }
    }
    var parts = dateStr.split('-');
    var dt = new Date(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]));
    var isSunday = dt.getDay() === 0;
    var isHoliday = Boolean(holiday) || isSunday;
    var holidayName = holiday ? holiday.name : isSunday ? 'วันอาทิตย์' : '';
    return {
      isHoliday: isHoliday,
      isCompanyHoliday: Boolean(holiday),
      isSunday: isSunday,
      holidayName: holidayName,
      rate: isHoliday ? 1 : 1.5
    };
  }

  // คำขอในระบบใหม่ (รหัส OT-) คิดชั่วโมงด้วยกฎเวลาพักเสมอ · แถวเก่า (ROW-) คงค่าเดิมเหมือนค่า N ในชีต
  function buildSeedRequests() {
    return buildRawSeedRequests().map(function (r) {
      if (r.id.indexOf('OT-') !== 0) return r;
      var c = calcHours(r.start, r.end, getHolidayInfo(r.date).isSunday);
      r.hours = c.hours;
      r.hoursText = c.hoursText;
      return r;
    });
  }

  function buildRawSeedRequests() {
    return [
      {
        id: 'OT-20261127-0001',
        name: 'สมชาย  มั่นคง',
        dept: 'Import&Export',
        date: '2026-11-27',
        start: '17:30',
        end: '20:00',
        hours: 2.5,
        hoursText: '2 ชม. 30 นาที',
        rate: 1.5,
        isHoliday: false,
        holidayName: '',
        reason: 'เปิด-ปิด เที่ยววิ่ง รอบเย็นลูกค้าส่งออกตู้แห้ง',
        status: 'pending_sup',
        supApprovedBy: '',
        mgrApprovedBy: '',
        keyedBy: '',
        lastApprovedAt: '',
        keyedAt: '',
        note: '',
        submittedAt: '2026-11-27T13:15+07:00',
        flags: ['consecutive_5d']
      },
      {
        id: 'OT-20261127-0002',
        name: 'ปรีชา แสนดี',
        dept: 'Import&Export',
        date: '2026-11-27',
        start: '17:30',
        end: '22:00',
        hours: 4.5,
        hoursText: '4 ชม. 30 นาที',
        rate: 1.5,
        isHoliday: false,
        holidayName: '',
        reason: 'เช็คสถานะรถ / ติดตามรถ ค้างโหลดหน้าโรงงาน',
        status: 'pending_sup',
        supApprovedBy: '',
        mgrApprovedBy: '',
        keyedBy: '',
        lastApprovedAt: '',
        keyedAt: '',
        note: '',
        submittedAt: '2026-11-27T13:40+07:00',
        flags: []
      },
      {
        id: 'OT-20261126-0009',
        name: 'อรุณี ทองคำ',
        dept: 'Import&Export',
        date: '2026-11-26',
        start: '18:00',
        end: '21:00',
        hours: 3,
        hoursText: '3 ชม.',
        rate: 1.5,
        isHoliday: false,
        holidayName: '',
        reason: 'รายงานสถานะรถให้ลูกค้า รอบค่ำสายเรือปิดตู้',
        status: 'pending_mgr',
        supApprovedBy: 'วิภาดา สายชล',
        mgrApprovedBy: '',
        keyedBy: '',
        lastApprovedAt: '2026-11-26T21:20+07:00',
        keyedAt: '',
        note: '',
        submittedAt: '2026-11-26T21:05+07:00',
        flags: []
      },
      {
        id: 'OT-20261126-0008',
        name: 'มานพ เจริญใจ',
        dept: 'Import&Export',
        date: '2026-11-26',
        start: '17:30',
        end: '19:30',
        hours: 2,
        hoursText: '2 ชม.',
        rate: 1.5,
        isHoliday: false,
        holidayName: '',
        reason: 'จัดแผนงานประจำวัน เที่ยววิ่งล่วงหน้าวันรุ่งขึ้น',
        status: 'pending_sup',
        supApprovedBy: '',
        mgrApprovedBy: '',
        keyedBy: '',
        lastApprovedAt: '',
        keyedAt: '',
        note: '',
        submittedAt: '2026-11-26T19:40+07:00',
        flags: []
      },
      {
        id: 'OT-20261125-0014',
        name: 'วิภาดา สายชล',
        dept: 'Import&Export',
        date: '2026-11-25',
        start: '17:30',
        end: '20:30',
        hours: 3,
        hoursText: '3 ชม.',
        rate: 1.5,
        isHoliday: false,
        holidayName: '',
        reason: 'อัพเดทสถานะรถให้ลูกค้า และประสานลานรับตู้',
        status: 'pending_mgr',
        supApprovedBy: 'วิภาดา สายชล',
        mgrApprovedBy: '',
        keyedBy: '',
        lastApprovedAt: '2026-11-25T20:35+07:00',
        keyedAt: '',
        note: '',
        submittedAt: '2026-11-25T20:35+07:00',
        flags: []
      },
      {
        id: 'OT-20261124-0011',
        name: 'สมชาย  มั่นคง',
        dept: 'Import&Export',
        date: '2026-11-24',
        start: '17:30',
        end: '20:00',
        hours: 2.5,
        hoursText: '2 ชม. 30 นาที',
        rate: 1.5,
        isHoliday: false,
        holidayName: '',
        reason: 'เช็ครถใน Digital Form และตรวจเอกสารคืนตู้',
        status: 'pending_key',
        supApprovedBy: 'วิภาดา สายชล',
        mgrApprovedBy: 'กิตติพงษ์ รุ่งเรือง',
        keyedBy: '',
        lastApprovedAt: '2026-11-25T09:10+07:00',
        keyedAt: '',
        note: '',
        submittedAt: '2026-11-24T20:10+07:00',
        flags: []
      },
      {
        id: 'OT-20261122-0004',
        name: 'ปรีชา แสนดี',
        dept: 'Import&Export',
        date: '2026-11-22',
        start: '08:30',
        end: '12:30',
        hours: 3.5,
        hoursText: '3 ชม. 30 นาที',
        rate: 1,
        isHoliday: true,
        holidayName: 'วันอาทิตย์',
        reason: 'เปิด-ปิด เที่ยววิ่ง ตู้เย็นรอบวันอาทิตย์',
        status: 'pending_key',
        supApprovedBy: 'วิภาดา สายชล',
        mgrApprovedBy: 'กิตติพงษ์ รุ่งเรือง',
        keyedBy: '',
        lastApprovedAt: '2026-11-23T10:05+07:00',
        keyedAt: '',
        note: '',
        submittedAt: '2026-11-22T12:45+07:00',
        flags: ['month_over_40h']
      },
      {
        id: 'OT-20261122-0003',
        name: 'สุนิสา ล้อมวงศ์',
        dept: 'Import&Export',
        date: '2026-11-22',
        start: '09:00',
        end: '12:00',
        hours: 3,
        hoursText: '3 ชม.',
        rate: 1,
        isHoliday: true,
        holidayName: 'วันอาทิตย์',
        reason: 'อัพเดทสถานะรถให้ลูกค้า เที่ยวข้ามแดน',
        status: 'pending_key',
        supApprovedBy: 'ธนกร พิทักษ์',
        mgrApprovedBy: 'กิตติพงษ์ รุ่งเรือง',
        keyedBy: '',
        lastApprovedAt: '2026-11-23T10:12+07:00',
        keyedAt: '',
        note: '',
        submittedAt: '2026-11-22T12:15+07:00',
        flags: []
      },
      {
        id: 'OT-20261119-0006',
        name: 'สมชาย  มั่นคง',
        dept: 'Import&Export',
        date: '2026-11-19',
        start: '18:00',
        end: '21:00',
        hours: 3,
        hoursText: '3 ชม.',
        rate: 1.5,
        isHoliday: false,
        holidayName: '',
        reason: 'เปิด-ปิด เที่ยววิ่ง ค้างส่งคืนตู้หนักท่าเรือ',
        status: 'keyed',
        supApprovedBy: 'วิภาดา สายชล',
        mgrApprovedBy: 'กิตติพงษ์ รุ่งเรือง',
        keyedBy: 'ณัฐธิดา สุขสันต์',
        lastApprovedAt: '2026-11-20T09:00+07:00',
        keyedAt: '2026-11-20T14:30+07:00',
        note: '',
        submittedAt: '2026-11-19T21:10+07:00',
        flags: []
      },
      {
        id: 'OT-20261115-0002',
        name: 'อรุณี ทองคำ',
        dept: 'Import&Export',
        date: '2026-11-15',
        start: '08:00',
        end: '11:30',
        hours: 3.5,
        hoursText: '3 ชม. 30 นาที',
        rate: 1,
        isHoliday: true,
        holidayName: 'วันอาทิตย์',
        reason: 'จัดแผนงานประจำวัน เตรียมแผนรับตู้เช้าวันจันทร์',
        status: 'keyed',
        supApprovedBy: 'วิภาดา สายชล',
        mgrApprovedBy: 'กิตติพงษ์ รุ่งเรือง',
        keyedBy: 'ณัฐธิดา สุขสันต์',
        lastApprovedAt: '2026-11-16T08:45+07:00',
        keyedAt: '2026-11-16T15:10+07:00',
        note: '',
        submittedAt: '2026-11-15T11:45+07:00',
        flags: []
      },
      {
        id: 'OT-20261112-0005',
        name: 'ณัฐธิดา สุขสันต์',
        dept: 'Import&Export',
        date: '2026-11-12',
        start: '17:30',
        end: '19:30',
        hours: 2,
        hoursText: '2 ชม.',
        rate: 1.5,
        isHoliday: false,
        holidayName: '',
        reason: 'เช็ครถใน Digital Form และสรุปเอกสารส่งบัญชี',
        status: 'keyed',
        supApprovedBy: 'กิตติพงษ์ รุ่งเรือง',
        mgrApprovedBy: 'กิตติพงษ์ รุ่งเรือง',
        keyedBy: 'ณัฐธิดา สุขสันต์',
        lastApprovedAt: '2026-11-13T09:15+07:00',
        keyedAt: '2026-11-13T11:20+07:00',
        note: '',
        submittedAt: '2026-11-12T19:40+07:00',
        flags: []
      },
      {
        id: 'OT-20261118-0007',
        name: 'ปรีชา แสนดี',
        dept: 'Import&Export',
        date: '2026-11-18',
        start: '17:30',
        end: '19:00',
        hours: 1.5,
        hoursText: '1 ชม. 30 นาที',
        rate: 1.5,
        isHoliday: false,
        holidayName: '',
        reason: 'ติดตามรถเข้าท่าเรือ (ลงเวลาซ้ำกับใบเดิม)',
        status: 'rejected',
        supApprovedBy: '',
        mgrApprovedBy: '',
        keyedBy: '',
        lastApprovedAt: '2026-11-19T08:30+07:00',
        keyedAt: '',
        note: 'เวลาซ้ำกับรายการก่อนหน้า กรุณาตรวจสอบช่วงเวลาแล้วส่งใหม่',
        submittedAt: '2026-11-18T19:15+07:00',
        flags: ['overlap']
      },
      {
        id: 'ROW-108',
        name: 'สมชาย  มั่นคง',
        dept: 'Import&Export',
        date: '2026-10-23',
        start: '09:00',
        end: '13:00',
        hours: 4,
        hoursText: '4 ชม.',
        rate: 1,
        isHoliday: true,
        holidayName: 'วันปิยมหาราช',
        reason: 'เปิด-ปิด เที่ยววิ่ง รอบวันหยุดนักขัตฤกษ์',
        status: 'keyed',
        supApprovedBy: 'วิภาดา สายชล',
        mgrApprovedBy: 'กิตติพงษ์ รุ่งเรือง',
        keyedBy: 'ณัฐธิดา สุขสันต์',
        lastApprovedAt: '2026-10-24T09:00+07:00',
        keyedAt: '2026-10-24T16:00+07:00',
        note: '',
        submittedAt: '2026-10-23T13:15+07:00',
        flags: []
      },
      {
        id: 'ROW-104',
        name: 'ปรีชา แสนดี',
        dept: 'Import&Export',
        date: '2026-10-20',
        start: '17:30',
        end: '20:30',
        hours: 3,
        hoursText: '3 ชม.',
        rate: 1.5,
        isHoliday: false,
        holidayName: '',
        reason: 'รายงานสถานะรถให้ลูกค้า เที่ยวส่งออกรอบค่ำ',
        status: 'keyed',
        supApprovedBy: 'วิภาดา สายชล',
        mgrApprovedBy: 'กิตติพงษ์ รุ่งเรือง',
        keyedBy: 'ณัฐธิดา สุขสันต์',
        lastApprovedAt: '2026-10-21T08:50+07:00',
        keyedAt: '2026-10-21T15:00+07:00',
        note: '',
        submittedAt: '2026-10-20T20:40+07:00',
        flags: []
      }
    ];
  }

  function loadState() {
    try {
      var raw = global.localStorage.getItem(STORAGE_KEY);
      if (raw) {
        var parsed = JSON.parse(raw);
        if (parsed && Array.isArray(parsed.requests)) {
          return parsed;
        }
      }
    } catch (err) {
      // ignore storage errors on strict file:// browsers
    }
    return {
      activeRole: 'manager',
      requests: buildSeedRequests(),
      clientReqMap: {},
      seq: 20
    };
  }

  function saveState(state) {
    try {
      global.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch (err) {
      // ignore storage quota / private mode
    }
  }

  var state = loadState();

  function getCurrentUser() {
    return MOCK_USERS[state.activeRole] || MOCK_USERS.employee;
  }

  function isSubordinate(supName, employeeName) {
    var list = TEAM_BY_SUPERVISOR[supName] || [];
    return list.indexOf(employeeName) !== -1;
  }

  function canViewRequest(user, req) {
    var roles = user.roles || [];
    if (roles.indexOf('manager') !== -1 || roles.indexOf('coordinator') !== -1) {
      return true;
    }
    if (req.name === user.name) {
      return true;
    }
    if (roles.indexOf('supervisor') !== -1 && isSubordinate(user.name, req.name)) {
      return true;
    }
    return false;
  }

  function computeCan(user, req) {
    var roles = user.roles || [];
    var isSup = roles.indexOf('supervisor') !== -1;
    var isMgr = roles.indexOf('manager') !== -1;
    var isCoord = roles.indexOf('coordinator') !== -1;

    var approve = false;
    var reject = false;
    var confirmKey = false;

    if (isMgr && (req.status === 'pending_sup' || req.status === 'pending_mgr')) {
      approve = true;
      reject = true;
    } else if (isSup && req.status === 'pending_sup' && isSubordinate(user.name, req.name)) {
      approve = true;
      reject = true;
    }

    if (isCoord && req.status === 'pending_key') {
      confirmKey = true;
    }

    return { approve: approve, reject: reject, confirmKey: confirmKey };
  }

  function decorateRequest(user, req) {
    return Object.assign({}, req, {
      flags: Array.isArray(req.flags) ? req.flags.slice() : [],
      can: computeCan(user, req)
    });
  }

  function ok(data) {
    return { ok: true, data: data };
  }

  function fail(code, message) {
    return { ok: false, error: { code: code, message: message } };
  }

  function recomputeFlagsForNew(req) {
    var flags = [];
    if (req.hours > 4) {
      flags.push('over_4h');
    }
    var monthKey = req.date.slice(0, 7);
    var monthTotal = req.hours;
    for (var i = 0; i < state.requests.length; i++) {
      var item = state.requests[i];
      if (item.name === req.name && item.status !== 'rejected' && item.date.slice(0, 7) === monthKey) {
        monthTotal += item.hours;
      }
    }
    if (monthTotal > 40) {
      flags.push('month_over_40h');
    }
    return flags;
  }

  function handleAction(action, params) {
    var p = params || {};
    var user = getCurrentUser();

    if (action === 'me') {
      return ok({
        name: user.name,
        email: user.email,
        dept: user.dept,
        roles: user.roles.slice(),
        teamSize: user.teamSize,
        reasons: DEFAULT_REASONS.slice(),
        holidays: HOLIDAYS.slice(),
        serverTime: formatBangkokISO(new Date())
      });
    }

    if (action === 'submitRequest') {
      var dateStr = String(p.date || '').trim();
      var start = String(p.start || '').trim();
      var end = String(p.end || '').trim();
      var reason = String(p.reason || '').trim();
      var clientRequestId = String(p.clientRequestId || '').trim();

      if (clientRequestId && state.clientReqMap[clientRequestId]) {
        var existingId = state.clientReqMap[clientRequestId];
        for (var k = 0; k < state.requests.length; k++) {
          if (state.requests[k].id === existingId) {
            return ok({ request: decorateRequest(user, state.requests[k]) });
          }
        }
      }

      if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) {
        return fail('INVALID', 'กรุณาเลือกวันที่ทำ OT ให้ถูกต้อง');
      }

      // ตรวจขอบเขตวันที่: ไม่เกิน +31 วัน และไม่ย้อนเกิน 60 วัน
      var now = new Date();
      var today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
      var dParts = dateStr.split('-');
      var targetDate = new Date(Number(dParts[0]), Number(dParts[1]) - 1, Number(dParts[2]));
      var diffDays = Math.round((targetDate.getTime() - today.getTime()) / 86400000);
      if (diffDays > 31) {
        return fail('INVALID', 'ไม่สามารถส่งคำขอล่วงหน้าเกิน 31 วันได้');
      }
      if (diffDays < -60) {
        return fail('INVALID', 'ไม่สามารถส่งคำขอย้อนหลังเกิน 60 วันได้');
      }

      var dayInfo = getHolidayInfo(dateStr);
      if (dayInfo.isCompanyHoliday) {
        return fail('INVALID', 'วันที่เลือกเป็นวันหยุดนักขัตฤกษ์ (' + dayInfo.holidayName + ') ไม่อนุญาตให้ทำ OT');
      }
      var calc = calcHours(start, end, dayInfo.isSunday);
      if (!calc.valid) {
        return fail('INVALID', 'เวลาสิ้นสุดต้องมากกว่าเวลาเริ่มในวันเดียวกัน (เฟส 1 ยังไม่รองรับ OT ข้ามเที่ยงคืน)');
      }

      if (!reason) {
        return fail('INVALID', 'กรุณาระบุเหตุผลในการขออนุมัติทำ OT');
      }
      if (reason.length > 500) {
        return fail('INVALID', 'เหตุผลต้องไม่เกิน 500 ตัวอักษร');
      }

      // ตรวจเวลาทับซ้อนกับคำขอเดิมของตัวเองที่ไม่ใช่ rejected
      var sMin = parseMinutes(start);
      var eMin = parseMinutes(end);
      for (var i = 0; i < state.requests.length; i++) {
        var r = state.requests[i];
        if (r.name === user.name && r.date === dateStr && r.status !== 'rejected') {
          var rs = parseMinutes(r.start);
          var re = parseMinutes(r.end);
          if (sMin < re && eMin > rs) {
            return fail(
              'CONFLICT',
              'ช่วงเวลา ' + start + '–' + end + ' ทับกับคำขอเดิมของคุณ (' + r.id + ' เวลา ' + r.start + '–' + r.end + ')'
            );
          }
        }
      }

      var holidayInfo = getHolidayInfo(dateStr);
      state.seq += 1;
      var compactDate = dateStr.replace(/-/g, '');
      var seqStr = String(state.seq);
      while (seqStr.length < 4) seqStr = '0' + seqStr;
      var newId = 'OT-' + compactDate + '-' + seqStr;

      var newReq = {
        id: newId,
        name: user.name,
        dept: user.dept || 'Import&Export',
        date: dateStr,
        start: start,
        end: end,
        hours: calc.hours,
        hoursText: calc.hoursText,
        rate: holidayInfo.rate,
        isHoliday: holidayInfo.isHoliday,
        holidayName: holidayInfo.holidayName,
        reason: reason,
        status: 'pending_sup',
        supApprovedBy: '',
        mgrApprovedBy: '',
        keyedBy: '',
        lastApprovedAt: '',
        keyedAt: '',
        note: '',
        submittedAt: formatBangkokISO(new Date()),
        flags: []
      };
      newReq.flags = recomputeFlagsForNew(newReq);

      state.requests.unshift(newReq);
      if (clientRequestId) {
        state.clientReqMap[clientRequestId] = newId;
      }
      saveState(state);

      return ok({ request: decorateRequest(user, newReq) });
    }

    if (action === 'listRequests') {
      var tab = p.tab || 'pending';
      var month = p.month || null;
      var q = String(p.q || '').trim().toLowerCase();
      var nameFilter = String(p.name || '').trim();

      var visible = [];
      for (var v = 0; v < state.requests.length; v++) {
        if (canViewRequest(user, state.requests[v])) {
          visible.push(state.requests[v]);
        }
      }

      var counts = { pending: 0, pending_key: 0, keyed: 0, rejected: 0, mine: 0 };
      var namesSet = {};
      for (var c = 0; c < visible.length; c++) {
        var item = visible[c];
        namesSet[item.name] = true;
        if (item.name === user.name) {
          counts.mine += 1;
        }
        if (item.status === 'pending_sup' || item.status === 'pending_mgr') {
          counts.pending += 1;
        } else if (item.status === 'pending_key') {
          counts.pending_key += 1;
        } else if (item.status === 'keyed') {
          counts.keyed += 1;
        } else if (item.status === 'rejected') {
          counts.rejected += 1;
        }
      }

      var filtered = [];
      for (var f = 0; f < visible.length; f++) {
        var it = visible[f];
        var matchTab = false;
        if (tab === 'mine') {
          matchTab = it.name === user.name;
        } else if (tab === 'pending') {
          matchTab = it.status === 'pending_sup' || it.status === 'pending_mgr';
        } else if (tab === 'pending_key') {
          matchTab = it.status === 'pending_key';
        } else if (tab === 'keyed') {
          matchTab = it.status === 'keyed';
        } else if (tab === 'rejected') {
          matchTab = it.status === 'rejected';
        }
        if (!matchTab) continue;

        if (month && it.date.slice(0, 7) !== month) continue;
        if (nameFilter && it.name !== nameFilter) continue;
        if (q) {
          var hay = (it.name + ' ' + it.reason + ' ' + it.id + ' ' + (it.note || '')).toLowerCase();
          if (hay.indexOf(q) === -1) continue;
        }
        filtered.push(decorateRequest(user, it));
      }

      // เรียงวันที่ทำ OT: แท็บรอ = เก่า → ใหม่ · แท็บอื่น = ใหม่ → เก่า
      var asc = tab === 'pending' || tab === 'pending_key';
      filtered.sort(function (a, b) {
        var ka = a.date + ' ' + a.start;
        var kb = b.date + ' ' + b.start;
        if (ka === kb) return a.id.localeCompare(b.id);
        return asc ? (ka < kb ? -1 : 1) : (ka > kb ? -1 : 1);
      });

      var names = Object.keys(namesSet).sort(function (a, b) {
        return a.localeCompare(b, 'th');
      });

      return ok({ items: filtered, counts: counts, names: names });
    }

    if (action === 'approve') {
      var target = findRequest(p.id);
      if (!target) return fail('NOT_FOUND', 'ไม่พบรายการคำขอนี้');
      if (p.expectedStatus && target.status !== p.expectedStatus) {
        return fail('CONFLICT', 'รายการนี้ถูกเปลี่ยนสถานะไปแล้ว กำลังโหลดข้อมูลล่าสุด');
      }
      var can = computeCan(user, target);
      if (!can.approve) {
        return fail('FORBIDDEN', 'คุณไม่มีสิทธิ์อนุมัติรายการนี้');
      }

      var nowIso = formatBangkokISO(new Date());
      var isMgr = user.roles.indexOf('manager') !== -1;
      if (isMgr) {
        if (!target.supApprovedBy) {
          target.supApprovedBy = user.name;
        }
        target.mgrApprovedBy = user.name;
        target.status = 'pending_key';
        target.lastApprovedAt = nowIso;
      } else {
        target.supApprovedBy = user.name;
        target.status = 'pending_mgr';
        target.lastApprovedAt = nowIso;
      }

      saveState(state);
      return ok({ request: decorateRequest(user, target) });
    }

    if (action === 'reject') {
      var targetRej = findRequest(p.id);
      if (!targetRej) return fail('NOT_FOUND', 'ไม่พบรายการคำขอนี้');
      if (p.expectedStatus && targetRej.status !== p.expectedStatus) {
        return fail('CONFLICT', 'รายการนี้ถูกเปลี่ยนสถานะไปแล้ว กำลังโหลดข้อมูลล่าสุด');
      }
      var canRej = computeCan(user, targetRej);
      if (!canRej.reject) {
        return fail('FORBIDDEN', 'คุณไม่มีสิทธิ์ไม่อนุมัติรายการนี้');
      }
      var note = String(p.note || '').trim();
      if (!note) {
        return fail('INVALID', 'กรุณาระบุเหตุผลที่ไม่อนุมัติ');
      }
      if (note.length > 300) {
        return fail('INVALID', 'เหตุผลที่ไม่อนุมัติต้องไม่เกิน 300 ตัวอักษร');
      }

      targetRej.note = note;
      targetRej.status = 'rejected';
      targetRej.lastApprovedAt = formatBangkokISO(new Date());
      saveState(state);
      return ok({ request: decorateRequest(user, targetRej) });
    }

    if (action === 'confirmKey') {
      var targetKey = findRequest(p.id);
      if (!targetKey) return fail('NOT_FOUND', 'ไม่พบรายการคำขอนี้');
      if (p.expectedStatus && targetKey.status !== p.expectedStatus) {
        return fail('CONFLICT', 'รายการนี้ถูกเปลี่ยนสถานะไปแล้ว กำลังโหลดข้อมูลล่าสุด');
      }
      var canKey = computeCan(user, targetKey);
      if (!canKey.confirmKey) {
        return fail('FORBIDDEN', 'เฉพาะผู้ประสานงาน (Coordinator) เท่านั้นที่ยืนยันคีย์เข้าระบบได้');
      }

      var nowKeyIso = formatBangkokISO(new Date());
      targetKey.keyedBy = user.name;
      targetKey.status = 'keyed';
      targetKey.keyedAt = nowKeyIso;
      saveState(state);
      return ok({ request: decorateRequest(user, targetKey) });
    }

    if (action === 'summary') {
      var visibleSum = [];
      var monthsMap = {};
      for (var s = 0; s < state.requests.length; s++) {
        var reqItem = state.requests[s];
        if (!canViewRequest(user, reqItem)) continue;
        visibleSum.push(reqItem);
        monthsMap[reqItem.date.slice(0, 7)] = true;
      }
      var months = Object.keys(monthsMap).sort().reverse();
      if (months.length === 0) {
        months = ['2026-11'];
      }
      var activeMonth = p.month && monthsMap[p.month] ? p.month : months[0];

      var cards = { totalHours: 0, h15: 0, h1: 0, pendingCount: 0, keyedHours: 0 };
      var peopleMap = {};

      for (var m = 0; m < visibleSum.length; m++) {
        var rItem = visibleSum[m];
        if (rItem.date.slice(0, 7) !== activeMonth) continue;
        if (rItem.status === 'rejected') continue;

        cards.totalHours = round2(cards.totalHours + rItem.hours);
        if (rItem.rate === 1) {
          cards.h1 = round2(cards.h1 + rItem.hours);
        } else {
          cards.h15 = round2(cards.h15 + rItem.hours);
        }
        if (rItem.status === 'pending_sup' || rItem.status === 'pending_mgr' || rItem.status === 'pending_key') {
          cards.pendingCount += 1;
        }
        if (rItem.status === 'keyed') {
          cards.keyedHours = round2(cards.keyedHours + rItem.hours);
        }

        if (!peopleMap[rItem.name]) {
          peopleMap[rItem.name] = {
            name: rItem.name,
            count: 0,
            hours: 0,
            h15: 0,
            h1: 0,
            keyedHours: 0
          };
        }
        var person = peopleMap[rItem.name];
        person.count += 1;
        person.hours = round2(person.hours + rItem.hours);
        if (rItem.rate === 1) {
          person.h1 = round2(person.h1 + rItem.hours);
        } else {
          person.h15 = round2(person.h15 + rItem.hours);
        }
        if (rItem.status === 'keyed') {
          person.keyedHours = round2(person.keyedHours + rItem.hours);
        }
      }

      var people = Object.keys(peopleMap)
        .map(function (k) {
          return peopleMap[k];
        })
        .sort(function (a, b) {
          if (b.hours !== a.hours) return b.hours - a.hours;
          return a.name.localeCompare(b.name, 'th');
        });

      return ok({
        month: activeMonth,
        months: months,
        cards: cards,
        people: people
      });
    }

    return fail('INVALID', 'ไม่รู้จักคำสั่ง: ' + action);
  }

  function findRequest(id) {
    for (var i = 0; i < state.requests.length; i++) {
      if (state.requests[i].id === id) return state.requests[i];
    }
    return null;
  }

  function round2(n) {
    return Math.round(n * 100) / 100;
  }

  global.OT_MOCK = {
    USERS: MOCK_USERS,
    HOLIDAYS: HOLIDAYS,
    calcHours: calcHours,
    getHolidayInfo: getHolidayInfo,
    getRole: function () {
      return state.activeRole;
    },
    setRole: function (roleKey) {
      if (MOCK_USERS[roleKey]) {
        state.activeRole = roleKey;
        saveState(state);
      }
      return getCurrentUser();
    },
    reset: function () {
      var prevRole = state.activeRole;
      state = {
        activeRole: prevRole,
        requests: buildSeedRequests(),
        clientReqMap: {},
        seq: 20
      };
      saveState(state);
    },
    call: function (action, params) {
      return new Promise(function (resolve) {
        // หน่วงเวลาสั้น ๆ เพื่อจำลองปุ่ม loading และกันกดซ้ำได้จริง
        setTimeout(function () {
          resolve(handleAction(action, params));
        }, 160);
      });
    }
  };
})(window);
