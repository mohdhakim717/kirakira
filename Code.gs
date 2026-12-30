/**
 * KiraKira - Google Apps Script Backend (Google Sheets Database)
 * ==============================================================
 * Tab 1 Name: Incomes
 *   Headers (Row 1): MonthYear | NetSalary | SideIncome | Notes | UpdatedAt
 *
 * Tab 2 Name: Commitments
 *   Headers (Row 1): ID | MonthYear | ItemName | Category | Amount | DueDate | Status | Notes | UpdatedAt
 *
 * Tab 3 Name (Auto-created for offline delete sync): DeletedLog
 *   Headers (Row 1): ID | DeletedAt
 *
 * Deployment Instructions:
 * 1. Open your Google Sheet -> Extensions -> Apps Script.
 * 2. Paste this entire file into Code.gs and click Save.
 * 3. Click Deploy -> New deployment -> Select type: Web app.
 * 4. Set "Execute as": Me
 * 5. Set "Who has access": Anyone
 * 6. Click Deploy, authorize access, and copy the Web App URL (.../exec) into KiraKira Settings.
 */

const SHEET_INCOMES = 'Incomes';
const SHEET_COMMITMENTS = 'Commitments';
const SHEET_DELETED = 'DeletedLog';

const INCOME_HEADERS = ['MonthYear', 'NetSalary', 'SideIncome', 'Notes', 'UpdatedAt'];
const COMMITMENT_HEADERS = ['ID', 'MonthYear', 'ItemName', 'Category', 'Amount', 'DueDate', 'Status', 'Notes', 'UpdatedAt'];
const DELETED_HEADERS = ['ID', 'DeletedAt'];

/**
 * Optional: Set an API secret string in Script Properties under key 'KIRAKIRA_SECRET'
 * if you want token verification on requests. Leave unset for standard URL-based access.
 */
function verifySecret_(reqSecret) {
  const configured = PropertiesService.getScriptProperties().getProperty('KIRAKIRA_SECRET');
  if (!configured) return true;
  return String(reqSecret || '') === String(configured);
}

/**
 * Handle GET requests: Pulls all records or checks connection health.
 */
function doGet(e) {
  try {
    const params = (e && e.parameter) ? e.parameter : {};
    if (!verifySecret_(params.secret)) {
      return jsonResponse_({ ok: false, error: 'PIN/Secret API tidak sah (Unauthorized).' });
    }

    const ss = SpreadsheetApp.getActiveSpreadsheet();
    ensureSheets_(ss);

    if (params.action === 'ping') {
      return jsonResponse_({
        ok: true,
        message: 'KiraKira Google Sheets DB bersedia!',
        sheetName: ss.getName(),
        serverTime: new Date().toISOString()
      });
    }

    const data = readAllData_(ss);
    return jsonResponse_({
      ok: true,
      action: 'pull',
      serverTime: new Date().toISOString(),
      ...data
    });
  } catch (err) {
    return jsonResponse_({ ok: false, error: err.message || String(err) });
  }
}

/**
 * Handle POST requests: Two-way smart sync or full push from KiraKira PWA.
 * Note: KiraKira sends Content-Type: text/plain;charset=utf-8 to avoid CORS preflight blocks in GAS.
 */
function doPost(e) {
  const lock = LockService.getScriptLock();
  try {
    lock.waitLock(15000);

    const rawBody = (e && e.postData && e.postData.contents) ? e.postData.contents : '{}';
    const payload = JSON.parse(rawBody);

    if (!verifySecret_(payload.secret)) {
      return jsonResponse_({ ok: false, error: 'PIN/Secret API tidak sah (Unauthorized).' });
    }

    const ss = SpreadsheetApp.getActiveSpreadsheet();
    ensureSheets_(ss);

    const action = payload.action || 'sync';

    if (action === 'setup') {
      return jsonResponse_({
        ok: true,
        message: 'Tab Incomes & Commitments berjaya disemak/dibina.',
        serverTime: new Date().toISOString()
      });
    }

    if (action === 'overwrite') {
      writeIncomes_(ss, payload.incomes || []);
      writeCommitments_(ss, payload.commitments || []);
      if (Array.isArray(payload.deletedIds) && payload.deletedIds.length > 0) {
        appendDeletedIds_(ss, payload.deletedIds);
      }
      const fresh = readAllData_(ss);
      return jsonResponse_({
        ok: true,
        action: 'overwrite',
        serverTime: new Date().toISOString(),
        ...fresh
      });
    }

    // Default: Smart Two-Way Merge ('sync') based on UpdatedAt timestamps & DeletedLog
    const current = readAllData_(ss);
    const deletedSet = new Set(current.deletedIds || []);

    if (Array.isArray(payload.deletedIds)) {
      payload.deletedIds.forEach(function(id) {
        if (id) deletedSet.add(String(id));
      });
    }

    // Merge Incomes by MonthYear (YYYY-MM)
    const incomeMap = {};
    (current.incomes || []).forEach(function(inc) {
      if (inc.monthYear) incomeMap[inc.monthYear] = inc;
    });
    (payload.incomes || []).forEach(function(clientInc) {
      if (!clientInc || !clientInc.monthYear) return;
      const key = normalizeMonthYear_(clientInc.monthYear);
      const existing = incomeMap[key];
      const clientTime = Date.parse(clientInc.updatedAt || 0) || 0;
      const serverTime = existing ? (Date.parse(existing.updatedAt || 0) || 0) : -1;
      if (!existing || clientTime >= serverTime) {
        incomeMap[key] = {
          monthYear: key,
          netSalary: Number(clientInc.netSalary) || 0,
          sideIncome: Number(clientInc.sideIncome) || 0,
          notes: String(clientInc.notes || ''),
          updatedAt: clientInc.updatedAt || new Date().toISOString()
        };
      }
    });

    // Merge Commitments by ID
    const commitmentMap = {};
    (current.commitments || []).forEach(function(item) {
      if (item.id && !deletedSet.has(String(item.id))) {
        commitmentMap[String(item.id)] = item;
      }
    });
    (payload.commitments || []).forEach(function(clientItem) {
      if (!clientItem || !clientItem.id) return;
      const id = String(clientItem.id);
      if (deletedSet.has(id)) return;

      const existing = commitmentMap[id];
      const clientTime = Date.parse(clientItem.updatedAt || 0) || 0;
      const serverTime = existing ? (Date.parse(existing.updatedAt || 0) || 0) : -1;

      if (!existing || clientTime >= serverTime) {
        commitmentMap[id] = {
          id: id,
          monthYear: normalizeMonthYear_(clientItem.monthYear),
          itemName: String(clientItem.itemName || '').trim(),
          category: String(clientItem.category || 'Fixed'),
          amount: Number(clientItem.amount) || 0,
          dueDate: normalizeDate_(clientItem.dueDate),
          status: clientItem.status === 'Paid' ? 'Paid' : 'Unpaid',
          notes: String(clientItem.notes || ''),
          updatedAt: clientItem.updatedAt || new Date().toISOString()
        };
      }
    });

    const mergedIncomes = Object.keys(incomeMap)
      .sort()
      .map(function(k) { return incomeMap[k]; });

    const mergedCommitments = Object.keys(commitmentMap)
      .map(function(k) { return commitmentMap[k]; })
      .sort(function(a, b) {
        if (a.monthYear !== b.monthYear) return a.monthYear.localeCompare(b.monthYear);
        return String(a.dueDate || '').localeCompare(String(b.dueDate || ''));
      });

    const mergedDeletedIds = Array.from(deletedSet).slice(-1000);

    writeIncomes_(ss, mergedIncomes);
    writeCommitments_(ss, mergedCommitments);
    writeDeletedIds_(ss, mergedDeletedIds);

    return jsonResponse_({
      ok: true,
      action: 'sync',
      serverTime: new Date().toISOString(),
      incomes: mergedIncomes,
      commitments: mergedCommitments,
      deletedIds: mergedDeletedIds
    });
  } catch (err) {
    return jsonResponse_({ ok: false, error: err.message || String(err) });
  } finally {
    try { lock.releaseLock(); } catch (_) {}
  }
}

/**
 * Ensures required tabs and exact headers exist, and formats header rows cleanly.
 */
function ensureSheets_(ss) {
  ensureSingleSheet_(ss, SHEET_INCOMES, INCOME_HEADERS);
  ensureSingleSheet_(ss, SHEET_COMMITMENTS, COMMITMENT_HEADERS);
  ensureSingleSheet_(ss, SHEET_DELETED, DELETED_HEADERS);
}

function ensureSingleSheet_(ss, name, headers) {
  let sheet = ss.getSheetByName(name);
  if (!sheet) {
    sheet = ss.insertSheet(name);
  }
  if (sheet.getLastRow() === 0) {
    sheet.getRange(1, 1, 1, headers.length).setValues([headers]);
    sheet.getRange(1, 1, 1, headers.length)
      .setFontWeight('bold')
      .setBackground('#0f172a')
      .setFontColor('#f8fafc');
    sheet.setFrozenRows(1);
  }
  return sheet;
}

/**
 * Reads all tabs into normalized JSON objects.
 */
function readAllData_(ss) {
  const tz = ss.getSpreadsheetTimeZone() || Session.getScriptTimeZone() || 'Asia/Kuala_Lumpur';

  // Read Incomes
  const incSheet = ss.getSheetByName(SHEET_INCOMES);
  const incomes = [];
  if (incSheet && incSheet.getLastRow() > 1) {
    const numRows = incSheet.getLastRow() - 1;
    const rawValues = incSheet.getRange(2, 1, numRows, INCOME_HEADERS.length).getValues();
    const dispValues = incSheet.getRange(2, 1, numRows, INCOME_HEADERS.length).getDisplayValues();

    for (let i = 0; i < numRows; i++) {
      const r = rawValues[i];
      const d = dispValues[i];
      const monthYear = normalizeMonthYear_(r[0], d[0], tz);
      if (!monthYear) continue;
      incomes.push({
        monthYear: monthYear,
        netSalary: Number(r[1]) || 0,
        sideIncome: Number(r[2]) || 0,
        notes: String(r[3] || ''),
        updatedAt: normalizeTimestamp_(r[4], tz)
      });
    }
  }

  // Read Commitments
  const comSheet = ss.getSheetByName(SHEET_COMMITMENTS);
  const commitments = [];
  if (comSheet && comSheet.getLastRow() > 1) {
    const numRows = comSheet.getLastRow() - 1;
    const rawValues = comSheet.getRange(2, 1, numRows, COMMITMENT_HEADERS.length).getValues();
    const dispValues = comSheet.getRange(2, 1, numRows, COMMITMENT_HEADERS.length).getDisplayValues();

    for (let i = 0; i < numRows; i++) {
      const r = rawValues[i];
      const d = dispValues[i];
      const id = String(r[0] || '').trim();
      if (!id) continue;
      commitments.push({
        id: id,
        monthYear: normalizeMonthYear_(r[1], d[1], tz),
        itemName: String(r[2] || '').trim(),
        category: String(r[3] || 'Fixed').trim(),
        amount: Number(r[4]) || 0,
        dueDate: normalizeDate_(r[5], d[5], tz),
        status: String(r[6] || 'Unpaid').trim() === 'Paid' ? 'Paid' : 'Unpaid',
        notes: String(r[7] || ''),
        updatedAt: normalizeTimestamp_(r[8], tz)
      });
    }
  }

  // Read DeletedLog
  const delSheet = ss.getSheetByName(SHEET_DELETED);
  const deletedIds = [];
  if (delSheet && delSheet.getLastRow() > 1) {
    const numRows = delSheet.getLastRow() - 1;
    const rawValues = delSheet.getRange(2, 1, numRows, 1).getValues();
    for (let i = 0; i < numRows; i++) {
      const id = String(rawValues[i][0] || '').trim();
      if (id) deletedIds.push(id);
    }
  }

  return { incomes: incomes, commitments: commitments, deletedIds: deletedIds };
}

/**
 * Writes Incomes array cleanly as plain text for MonthYear so Sheets doesn't mangle YYYY-MM.
 */
function writeIncomes_(ss, incomes) {
  const sheet = ensureSingleSheet_(ss, SHEET_INCOMES, INCOME_HEADERS);
  if (sheet.getLastRow() > 1) {
    sheet.getRange(2, 1, sheet.getLastRow() - 1, INCOME_HEADERS.length).clearContent();
  }
  if (!incomes.length) return;

  const rows = incomes.map(function(inc) {
    return [
      "'" + normalizeMonthYear_(inc.monthYear),
      Number(inc.netSalary) || 0,
      Number(inc.sideIncome) || 0,
      String(inc.notes || ''),
      String(inc.updatedAt || new Date().toISOString())
    ];
  });
  sheet.getRange(2, 1, rows.length, INCOME_HEADERS.length).setValues(rows);
  sheet.getRange(2, 2, rows.length, 2).setNumberFormat('#,##0.00');
}

/**
 * Writes Commitments array cleanly with plain-text prefixes on MonthYear & DueDate.
 */
function writeCommitments_(ss, commitments) {
  const sheet = ensureSingleSheet_(ss, SHEET_COMMITMENTS, COMMITMENT_HEADERS);
  if (sheet.getLastRow() > 1) {
    sheet.getRange(2, 1, sheet.getLastRow() - 1, COMMITMENT_HEADERS.length).clearContent();
  }
  if (!commitments.length) return;

  const rows = commitments.map(function(c) {
    return [
      String(c.id),
      "'" + normalizeMonthYear_(c.monthYear),
      String(c.itemName || ''),
      String(c.category || 'Fixed'),
      Number(c.amount) || 0,
      c.dueDate ? ("'" + normalizeDate_(c.dueDate)) : '',
      c.status === 'Paid' ? 'Paid' : 'Unpaid',
      String(c.notes || ''),
      String(c.updatedAt || new Date().toISOString())
    ];
  });
  sheet.getRange(2, 1, rows.length, COMMITMENT_HEADERS.length).setValues(rows);
  sheet.getRange(2, 5, rows.length, 1).setNumberFormat('#,##0.00');
}

function writeDeletedIds_(ss, ids) {
  const sheet = ensureSingleSheet_(ss, SHEET_DELETED, DELETED_HEADERS);
  if (sheet.getLastRow() > 1) {
    sheet.getRange(2, 1, sheet.getLastRow() - 1, DELETED_HEADERS.length).clearContent();
  }
  if (!ids.length) return;
  const now = new Date().toISOString();
  const rows = ids.map(function(id) { return [String(id), now]; });
  sheet.getRange(2, 1, rows.length, DELETED_HEADERS.length).setValues(rows);
}

function appendDeletedIds_(ss, ids) {
  const sheet = ensureSingleSheet_(ss, SHEET_DELETED, DELETED_HEADERS);
  const now = new Date().toISOString();
  const rows = ids.map(function(id) { return [String(id), now]; });
  sheet.getRange(sheet.getLastRow() + 1, 1, rows.length, DELETED_HEADERS.length).setValues(rows);
}

function normalizeMonthYear_(val, displayVal, tz) {
  if (val instanceof Date && !isNaN(val.getTime())) {
    return Utilities.formatDate(val, tz || 'Asia/Kuala_Lumpur', 'yyyy-MM');
  }
  const str = String(displayVal || val || '').replace(/^'/, '').trim();
  const match = str.match(/^(\d{4})-(\d{1,2})/);
  if (match) {
    return match[1] + '-' + ('0' + match[2]).slice(-2);
  }
  return str;
}

function normalizeDate_(val, displayVal, tz) {
  if (val instanceof Date && !isNaN(val.getTime())) {
    return Utilities.formatDate(val, tz || 'Asia/Kuala_Lumpur', 'yyyy-MM-dd');
  }
  const str = String(displayVal || val || '').replace(/^'/, '').trim();
  const match = str.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (match) {
    return match[1] + '-' + ('0' + match[2]).slice(-2) + '-' + ('0' + match[3]).slice(-2);
  }
  return str;
}

function normalizeTimestamp_(val, tz) {
  if (val instanceof Date && !isNaN(val.getTime())) {
    return val.toISOString();
  }
  const str = String(val || '').trim();
  return str || new Date(0).toISOString();
}

function jsonResponse_(obj) {
  return ContentService
    .createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}
