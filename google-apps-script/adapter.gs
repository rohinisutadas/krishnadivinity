// Core.gs is generated from backend/core.mjs by npm run build.
function doGet(e) {
  if (e && e.parameter && e.parameter['hub.mode']) {
    if (typeof handleWhatsAppWebhookGet_ === 'function') {
      return handleWhatsAppWebhookGet_(e);
    }
  }
  var action = (e && e.parameter && e.parameter.action) || '';
  var course = (e && e.parameter && e.parameter.course) || '';
  if (action === 'getLessons' || course) {
    try {
      var book = null;
      try { book = SpreadsheetApp.getActiveSpreadsheet(); } catch(err) {}
      if (!book) {
        var settings = PropertiesService.getScriptProperties();
        var sheetId = (settings && settings.getProperty('SPREADSHEET_ID')) || '1PgupS-wlHJcqDAsP8HskS9YMysHL2Mqf8yyy2QAK3dA';
        book = SpreadsheetApp.openById(sheetId);
      }
      var sheet = book.getSheetByName('Lessons');
      if (!sheet) return output_({ok:true, lessons:[]});
      var data = sheet.getDataRange().getValues();
      if (data.length <= 1) return output_({ok:true, lessons:[]});

      var headers = (data[0] || []).map(function(h) {
        return String(h || '').trim().toLowerCase().replace(/[\s_-]+/g, '');
      });
      function getCol(row, colName, fallbackIdx) {
        var idx = headers.indexOf(colName);
        if (idx >= 0 && row[idx] !== undefined && row[idx] !== null) return String(row[idx]).trim();
        if (fallbackIdx !== undefined && row[fallbackIdx] !== undefined && row[fallbackIdx] !== null) return String(row[fallbackIdx]).trim();
        return '';
      }

      var lessons = [];
      for (var i = 1; i < data.length; i++) {
        var row = data[i];
        if (!row[0]) continue;
        var rowCourse = getCol(row, 'course', 0);
        if (!course || rowCourse.toLowerCase() === course.toLowerCase()) {
          var p1 = getCol(row, 'pdf1') || getCol(row, 'pdf') || getCol(row, 'pdfurl1') || getCol(row, 'pdfurl', 5);
          var p1Label = getCol(row, 'pdflabel1') || getCol(row, 'pdflabel') || 'PDF 1: Class Notes';
          var p2 = getCol(row, 'pdf2') || getCol(row, 'pdfurl2');
          var p2Label = getCol(row, 'pdflabel2') || 'PDF 2: Practice Material';
          var p3 = getCol(row, 'pdf3') || getCol(row, 'pdfurl3');
          var p3Label = getCol(row, 'pdflabel3') || 'PDF 3: Reference Guide';

          var pdfList = [];
          if (p1) pdfList.push({ url: p1, label: p1Label });
          if (p2) pdfList.push({ url: p2, label: p2Label });
          if (p3) pdfList.push({ url: p3, label: p3Label });

          lessons.push({
            course: rowCourse,
            module: getCol(row, 'module', 1) || 'General',
            classNo: getCol(row, 'classno') || getCol(row, 'class', 2) || String(i),
            title: getCol(row, 'title', 3) || ('Class ' + i),
            youtube: getCol(row, 'youtube') || getCol(row, 'youtubeurl', 4),
            duration: getCol(row, 'duration', 6),
            description: getCol(row, 'description') || getCol(row, 'desc'),
            pdf: p1,
            pdfLabel: p1Label,
            pdfs: pdfList
          });
        }
      }
      return output_({ok:true, lessons:lessons});
    } catch(err) {
      return output_({ok:false, error:err.toString()});
    }
  }
  return output_({ok:false, error:'Use the registration website.'});
}
function output_(data) {
  return ContentService.createTextOutput(JSON.stringify(data)).setMimeType(ContentService.MimeType.JSON);
}
function doPost(e) {
  var lock = LockService.getScriptLock();
  try {
    var settings = PropertiesService.getScriptProperties();
    var secret = settings.getProperty('REGISTRATION_SECRET');
    var text = e && e.postData && e.postData.contents;
    if (!text) return output_({ok:false});
    var payload = JSON.parse(text);

    // Route Meta WhatsApp Cloud API webhooks cleanly without blocking website/Razorpay calls
    if (payload && (payload.object === 'whatsapp_business_account' || (payload.entry && !payload.secret && !payload.event))) {
      if (typeof handleWhatsAppWebhookPost_ === 'function') {
        return handleWhatsAppWebhookPost_(payload);
      }
      return ContentService.createTextOutput('EVENT_RECEIVED');
    }

    if (text.length > 12000) return output_({ok:false});
    var providedSecret = (payload && payload.secret) || (e && e.parameter && e.parameter.secret);
    if (!secret || secret.length<32 || providedSecret!==secret) return output_({ok:false});

    // Handle Razorpay Webhook Event: payment.captured or order.paid
    if (payload.event === 'payment.captured' || payload.event === 'order.paid') {
      var pEntity = (payload.payload && payload.payload.payment && payload.payload.payment.entity) || {};
      var rId = pEntity.notes && (pEntity.notes.registration_id || pEntity.notes.registrationId);
      if (rId && pEntity.id) {
        payload.payment = {
          registration_id: rId,
          provider_order_id: pEntity.order_id || '',
          provider_payment_id: pEntity.id,
          amount_inr: pEntity.amount ? Math.round(pEntity.amount / 100) : 108,
          currency: pEntity.currency || 'INR',
          method: pEntity.method || 'razorpay',
          status: 'captured'
        };
      }
    }

    if (!lock.tryLock(10000)) return output_({ok:false,error:'busy'});
    var book = SpreadsheetApp.openById(settings.getProperty('SPREADSHEET_ID'));
    var db = {}, ids = {};
    Object.keys(SCHEMA).forEach(function(name) {
      var sheet = book.getSheetByName(name);
      if (!sheet) throw new Error('missing_sheet');
      var values = sheet.getDataRange().getDisplayValues();
      if (JSON.stringify(values[0])!==JSON.stringify(SCHEMA[name])) throw new Error('invalid_headers');
      ids[name]=sheet.getSheetId();
      db[name]=values.slice(1).filter(function(row){return row[0];}).map(function(row) {
        var record={}; SCHEMA[name].forEach(function(key,i){record[key]=row[i] || '';}); return record;
      });
    });

    if (payload.payment) {
      if (!payload.payment.registration_id || !payload.payment.provider_payment_id) return output_({ok:false,error:'invalid_payment'});
      var regLookup = (db.Registrations || []).find(function(r){ return r.registration_id === payload.payment.registration_id; });
      if (regLookup && !payload.payment.amount_inr) {
        payload.payment.amount_inr = Number(regLookup.amount_due_inr) || 108;
      }
      var payMutation = paymentMutation(payload.payment, db, new Date(), function(){ return Utilities.getUuid(); });
      var regRowIdx = -1;
      for (var r = 0; r < db.Registrations.length; r++) {
        if (db.Registrations[r].registration_id === payload.payment.registration_id) {
          regRowIdx = r;
          break;
        }
      }
      if (regRowIdx === -1) throw new Error('registration_not_found');
      var regSheet = book.getSheetByName('Registrations');
      regSheet.getRange(regRowIdx + 2, 9).setValue('confirmed');
      // PERMANENT FIX: Every student who pays gets active status!
      regSheet.getRange(regRowIdx + 2, 10).setValue('active');
      regSheet.getRange(regRowIdx + 2, 11).setValue('active');
      if (payMutation.rows.length) {
        var payRequests = payMutation.rows.map(function(row){
          return {appendCells:{sheetId:ids[row.sheet],rows:[{values:SCHEMA[row.sheet].map(function(key){
            var val = row.record[key];
            return {userEnteredValue:typeof val==='number'?{numberValue:val}:{stringValue:String(val == null?'':val)}};
          })}],fields:'userEnteredValue'}};
        });
        Sheets.Spreadsheets.batchUpdate({requests:payRequests}, book.getId());
      }

      // Automatically send confirmation email with batch and contact details
      try {
        var regRecord = db.Registrations[regRowIdx];
        var studentRecord = db.Students.find(function(s){ return s.student_id === regRecord.student_id; });
        var batchRecord = db.Batches.find(function(b){ return b.batch_id === regRecord.batch_id; });
        sendConfirmationEmail_(studentRecord, regRecord, batchRecord, payload.payment);
      } catch (mailErr) {
        console.error('sendConfirmationEmail error: ' + mailErr);
      }

      return output_({ok:true,confirmed:true,paymentReference:payMutation.paymentReference});
    }

    if (payload.action === 'updateBatchDates') {
      var batchSheet = book.getSheetByName('Batches');
      if (batchSheet) {
        var newDate = payload.date || '2026-11-22T18:00:00+05:30';
        batchSheet.getRange(2, 3).setValue(newDate);
        batchSheet.getRange(3, 3).setValue(newDate);
        return output_({ok:true, updated:true, date:newDate});
      }
      return output_({ok:false, error:'missing_batches_sheet'});
    }

    if (payload.action === 'setupWhatsAppColumn') {
      var overviewSheet = book.getSheetByName('Payment Overview');
      if (!overviewSheet) return output_({ok:false, error:'missing_overview_sheet'});
      
      overviewSheet.getRange('O1:O').clearContent();
      var arrayFormula = '={"1-Click WhatsApp Invite"; ARRAYFORMULA('
        + 'IF((D2:D="") + (F2:F=""), "", '
        + 'HYPERLINK('
        + '"https://wa.me/" & SUBSTITUTE(SUBSTITUTE(SUBSTITUTE(SUBSTITUTE(F2:F, "+", ""), " ", ""), "-", ""), "(", "") & "?text=" '
        + '& "Hare%20Krishna%20" & SUBSTITUTE(TRIM(D2:D), " ", "%20") & "%20Ji!%20Thank%20you%20for%20paying%20for%20" & SUBSTITUTE(TRIM(G2:G), " ", "%20") & ".%20Join%20our%20paid%20link:%20" '
        + '& IF(REGEXMATCH(G2:G, "(?i)ai"), "https://t.me/%2BZlaykICRsNswZDI9", "https://t.me/%2BaBgI6ELFZSI4Mzdl"), '
        + '"📲 Send Invite to " & TRIM(D2:D)'
        + ')'
        + '))}';

      overviewSheet.getRange('O1').setFormula(arrayFormula);
      overviewSheet.getRange('O1')
        .setFontWeight('bold')
        .setBackground('#dcfce7')
        .setFontColor('#166534');
      overviewSheet.setColumnWidth(15, 240);
      return output_({ok:true, updated:true});
    }

    if (payload.action === 'cleanDuplicateOfflinePayment') {
      cleanDuplicateOfflinePayment();
      return output_({ok:true, cleaned:true});
    }

    if (payload.action === 'sendTestConfirmationEmail') {
      var targetEmail = payload.email;
      if (!targetEmail) return output_({ok:false, error:'missing_email'});
      var testCourse = (payload.course === 'gita') ? 'gita' : 'ai';
      var dummyStudent = { full_name: payload.name || 'Test Student', email: targetEmail };
      var dummyReg = {
        registration_id: 'REG-TEST-' + Math.floor(Math.random()*10000),
        course: testCourse,
        plan: testCourse === 'gita' ? 'gita-lifetime' : (payload.plan || 'ai-3m'),
        batch_id: 'BATCH-TEST-01'
      };
      var dummyBatch = {
        batch_id: 'BATCH-TEST-01',
        start_at: '2026-11-22T18:00:00+05:30',
        instructor: 'Rohini Suta Dasa',
        schedule: 'Sunday 6:00 PM IST'
      };
      var dummyPayment = {
        amount_inr: testCourse === 'gita' ? 108 : 110,
        provider_payment_id: 'pay_test_' + Date.now()
      };
      sendConfirmationEmail_(dummyStudent, dummyReg, dummyBatch, dummyPayment);
      return output_({ok:true, sent:true, email:targetEmail, course:testCourse});
    }

    var validated = validate(Object.assign({},payload.registration,{consent:true}));
    if (Object.keys(validated.errors).length) return output_({ok:false});
    var mutation = registrationMutation(validated.data,db,new Date(),function(){return Utilities.getUuid();});
    if (mutation.rows.length) {
      // One atomic Sheets batch: both student and registration are saved, or neither is.
      // Explicit stringValue prevents formula injection (including names beginning '=').
      var requests=mutation.rows.map(function(row){return {appendCells:{sheetId:ids[row.sheet],rows:[{values:SCHEMA[row.sheet].map(function(key){var value=row.record[key]; return {userEnteredValue:typeof value==='number'?{numberValue:value}:{stringValue:String(value == null?'':value)}};})}],fields:'userEnteredValue'}};});
      Sheets.Spreadsheets.batchUpdate({requests:requests},book.getId());
    }

    // Automatically create Razorpay Order for instant dynamic UPI QR code generation
    var receipt = mutation.receipt;
    try {
      var keyId = settings.getProperty('RAZORPAY_KEY_ID') || 'rzp_live_TqtLjeTj9XYzsx';
      var keySecret = settings.getProperty('RAZORPAY_KEY_SECRET') || 'waim48eDyWWgSau61OpX7vKz';
      if (keyId && keySecret && receipt.amountDue > 0) {
        var authHeader = 'Basic ' + Utilities.base64Encode(keyId + ':' + keySecret);
        var orderRes = UrlFetchApp.fetch('https://api.razorpay.com/v1/orders', {
          method: 'post',
          headers: {
            'Authorization': authHeader,
            'Content-Type': 'application/json'
          },
          payload: JSON.stringify({
            amount: receipt.amountDue * 100,
            currency: 'INR',
            receipt: receipt.registrationId.slice(0, 40),
            notes: {
              registration_id: receipt.registrationId,
              plan: validated.data.plan
            }
          }),
          muteHttpExceptions: true
        });
        var orderData = JSON.parse(orderRes.getContentText());
        if (orderData && orderData.id) {
          receipt.orderId = orderData.id;
          receipt.keyId = keyId;
        } else {
          receipt.orderError = 'Razorpay response: ' + orderRes.getContentText();
        }
      }
    } catch (orderErr) {
      console.error('Razorpay order creation error: ' + orderErr);
      receipt.orderError = 'Exception: ' + orderErr.toString();
    }

    return output_({ok:true,receipt:receipt});
  } catch (err) {
    return output_({ok:false,error:'storage_unavailable'});
  } finally {
    if (lock.hasLock()) lock.releaseLock();
  }
}

function sendConfirmationEmail_(student, reg, batch, payment) {
  if (typeof MailApp === 'undefined') return;
  if (!student || !student.email) return;

  var planDetails = (typeof PLANS !== 'undefined' && PLANS[reg.plan]) ? PLANS[reg.plan] : {
    name: reg.course === 'gita' ? 'Gita Foundation Course' : 'Practical AI Course',
    price: payment.amount_inr || 108
  };

  var courseName = planDetails.name;
  var studentName = student.full_name || 'Seeker';
  var batchId = reg.batch_id || 'To be allocated';

  var batchTiming = 'To be announced in batch WhatsApp community';
  if (batch && batch.start_at) {
    try {
      var d = new Date(batch.start_at);
      batchTiming = Utilities.formatDate(d, 'Asia/Kolkata', 'EEEE, d MMMM yyyy, hh:mm a') + ' IST';
    } catch (e) {
      batchTiming = batch.start_at;
    }
  }

  var instructor = (batch && batch.instructor) ? batch.instructor : 'Rohini Suta Dasa';
  var schedule = (batch && batch.schedule) ? batch.schedule : 'Live Interactive Online Sessions';
  var amountPaid = payment.amount_inr || planDetails.price || 108;
  var paymentId = payment.provider_payment_id || '';
  var regRef = reg.registration_id || '';

  var isAiCourse = (String(reg.course || '').trim().toLowerCase() === 'ai' || (reg.plan && String(reg.plan).trim().toLowerCase().indexOf('ai') === 0));
  var paidTelegramGroupLink = isAiCourse ? 'https://t.me/+ZlaykICRsNswZDI9' : 'https://t.me/+aBgI6ELFZSI4Mzdl';
  var paidGroupName = isAiCourse ? 'Paid AI Batch Group' : 'Paid Gita Batch Group';

  var portalLink = 'https://krishnadivinity.in/portal.html';
  var supportNo = '+917356052212';
  var waSupportLink = 'https://wa.me/917356052212';

  var subject = '🌸 Enrollment Confirmed: ' + courseName + ' (' + paidGroupName + ' Invite Inside) | Krishna Divinity';

  var htmlBody = '<!DOCTYPE html>'
    + '<html>'
    + '<head><meta charset="utf-8"></head>'
    + '<body style="margin:0;padding:20px 0;background-color:#f9fafb;font-family:-apple-system,BlinkMacSystemFont,\'Segoe UI\',Roboto,Helvetica,Arial,sans-serif;color:#1f2937;line-height:1.6;">'
    + '<div style="max-width:600px;margin:0 auto;background:#ffffff;border-radius:12px;border:1px solid #e5e7eb;overflow:hidden;box-shadow:0 4px 6px -1px rgba(0,0,0,0.06);">'
    + '  <div style="background:linear-gradient(135deg,#92400e,#b45309);padding:26px 20px;text-align:center;color:#ffffff;">'
    + '    <h1 style="margin:0;font-size:24px;letter-spacing:1px;font-weight:700;">KRISHNA DIVINITY</h1>'
    + '    <p style="margin:6px 0 0;font-size:14px;opacity:0.92;">Ancient Wisdom &bull; Modern Skills &bull; Meaningful Living</p>'
    + '  </div>'
    + '  <div style="padding:28px 24px;">'
    + '    <p style="font-size:16px;margin-top:0;"><strong>Hare Krishna ' + studentName + ' Ji,</strong></p>'
    + '    <p style="color:#4b5563;font-size:15px;">Your payment has been received successfully! Your seat for <strong>' + courseName + '</strong> is officially confirmed.</p>'
    + '    <div style="background:#fdfaf3;border:1px solid #fde68a;border-radius:8px;padding:18px 20px;margin:22px 0;">'
    + '      <h3 style="margin:0 0 12px;color:#92400e;font-size:16px;border-bottom:1px solid #fef08a;padding-bottom:8px;">📋 Batch & Enrollment Details</h3>'
    + '      <table style="width:100%;border-collapse:collapse;font-size:14px;">'
    + '        <tr><td style="padding:6px 0;color:#6b7280;width:38%;">Course:</td><td style="padding:6px 0;font-weight:600;color:#111827;">' + courseName + '</td></tr>'
    + '        <tr><td style="padding:6px 0;color:#6b7280;">Validity:</td><td style="padding:6px 0;font-weight:600;color:#b45309;">' + (planDetails.validityLabel || 'Lifetime Access') + '</td></tr>'
    + '        <tr><td style="padding:6px 0;color:#6b7280;">Batch ID:</td><td style="padding:6px 0;font-weight:600;color:#111827;">' + batchId + '</td></tr>'
    + '        <tr><td style="padding:6px 0;color:#6b7280;">Start Date & Time:</td><td style="padding:6px 0;font-weight:600;color:#b45309;">' + batchTiming + '</td></tr>'
    + '        <tr><td style="padding:6px 0;color:#6b7280;">Instructor:</td><td style="padding:6px 0;color:#111827;">' + instructor + '</td></tr>'
    + '        <tr><td style="padding:6px 0;color:#6b7280;">Format:</td><td style="padding:6px 0;color:#111827;">' + schedule + '</td></tr>'
    + '        <tr><td style="padding:6px 0;color:#6b7280;">Amount Paid:</td><td style="padding:6px 0;font-weight:600;color:#166534;">₹' + amountPaid + ' (Confirmed)</td></tr>'
    + '        <tr><td style="padding:6px 0;color:#6b7280;">Payment ID:</td><td style="padding:6px 0;font-family:monospace;color:#4b5563;">' + paymentId + '</td></tr>'
    + '        <tr><td style="padding:6px 0;color:#6b7280;">Registration Ref:</td><td style="padding:6px 0;font-family:monospace;color:#4b5563;">' + regRef + '</td></tr>'
    + '      </table>'
    + '    </div>'
    + '    <div style="background:#eff6ff;border:1px solid #bfdbfe;border-radius:8px;padding:20px;margin:20px 0;text-align:center;">'
    + '      <h3 style="margin:0 0 8px;color:#1e40af;font-size:16px;">🎓 Access Your Course Videos & PDF Notes</h3>'
    + '      <p style="margin:0 0 14px;font-size:14px;color:#1e3a8a;">Watch recorded lectures and download PDF learning notes anytime.</p>'
    + '      <a href="' + portalLink + '" style="display:inline-block;background:#2563eb;color:#ffffff;text-decoration:none;padding:12px 26px;border-radius:6px;font-weight:600;font-size:15px;box-shadow:0 2px 4px rgba(37,99,235,0.3);">▶ Open Student Portal</a>'
    + '    </div>'
    + '    <div style="background:#f0fdf4;border:1px solid #bbf7d0;border-radius:8px;padding:20px;margin:20px 0;text-align:center;">'
    + '      <h3 style="margin:0 0 8px;color:#166534;font-size:16px;">📲 Join Your ' + paidGroupName + '</h3>'
    + '      <p style="margin:0 0 14px;font-size:14px;color:#15803d;">Live Zoom class links, reminders, updates, and Q&A are shared in this private paid community.</p>'
    + '      <a href="' + paidTelegramGroupLink + '" style="display:inline-block;background:#0284c7;color:#ffffff;text-decoration:none;padding:12px 26px;border-radius:6px;font-weight:600;font-size:15px;box-shadow:0 2px 4px rgba(2,132,199,0.3);">✈ Join ' + paidGroupName + ' (Telegram)</a>'
    + '    </div>'
    + '    <div style="margin-top:24px;border-top:1px solid #e5e7eb;padding-top:16px;font-size:14px;color:#6b7280;">'
    + '      <p style="margin:0 0 8px;"><strong>📞 Need Help or Batch Transfer?</strong></p>'
    + '      <p style="margin:0;">Support Phone / WhatsApp: <a href="' + waSupportLink + '" style="color:#b45309;font-weight:600;text-decoration:none;">' + supportNo + '</a></p>'
    + '    </div>'
    + '    <p style="font-size:13px;color:#9ca3af;margin-top:20px;margin-bottom:0;">Warm regards,<br><strong style="color:#4b5563;">Krishna Divinity Team</strong></p>'
    + '  </div>'
    + '</div>'
    + '</body>'
    + '</html>';

  var plainBody = 'Hare Krishna ' + studentName + ' Ji,\n\n'
    + 'Your payment for ' + courseName + ' has been received and your seat is confirmed.\n\n'
    + '--- BATCH & ENROLLMENT DETAILS ---\n'
    + 'Course: ' + courseName + '\n'
    + 'Validity: ' + (planDetails.validityLabel || 'Lifetime Access') + '\n'
    + 'Batch ID: ' + batchId + '\n'
    + 'Start Date & Time: ' + batchTiming + '\n'
    + 'Instructor: ' + instructor + '\n'
    + 'Amount Paid: ₹' + amountPaid + ' (Confirmed)\n'
    + 'Payment ID: ' + paymentId + '\n'
    + 'Registration Reference: ' + regRef + '\n\n'
    + '--- STUDENT PORTAL ---\n'
    + 'Access your course recordings & PDF notes:\n'
    + portalLink + '\n\n'
    + '--- JOIN TELEGRAM SUPERGROUP ---\n'
    + 'Join our official Telegram community for Zoom links and class updates:\n'
    + paidTelegramGroupLink + '\n\n'
    + 'Support Phone / WhatsApp: ' + supportNo + ' (' + waSupportLink + ')\n\n'
    + 'Warm regards,\nKrishna Divinity Team';

  MailApp.sendEmail({
    to: student.email,
    subject: subject,
    body: plainBody,
    htmlBody: htmlBody,
    name: 'Krishna Divinity'
  });
}

/**
 * Smart, Non-Destructive Refresh for 'Leads & Retargeting':
 * 1. PRESERVES existing rows and your '✅ Sent' timestamps completely.
 * 2. FILTERS OUT junk records (will NEVER re-add blank 'Seeker' rows without emails/phones).
 * 3. ONLY APPENDS new unpaid students who registered since your last check.
 * 4. DETECTS CONVERSIONS: If an unpaid student has since paid, it marks them '🎉 Converted (Paid)'.
 */
function refreshRetargetingSheet() {
  var settings = PropertiesService.getScriptProperties();
  var sheetId = (settings && settings.getProperty('SPREADSHEET_ID')) || '1PgupS-wlHJcqDAsP8HskS9YMysHL2Mqf8yyy2QAK3dA';
  var book = SpreadsheetApp.openById(sheetId);

  var regSheet = book.getSheetByName('Registrations');
  var paySheet = book.getSheetByName('Payments');
  var stuSheet = book.getSheetByName('Students');
  var leadSheet = book.getSheetByName('Leads & Retargeting');
  if (!regSheet || !paySheet || !stuSheet) return;

  if (!leadSheet) {
    leadSheet = book.insertSheet('Leads & Retargeting');
  }

  // 1. Read existing rows in Leads & Retargeting to avoid overwriting or duplicates
  var existingData = leadSheet.getDataRange().getValues();
  var existingEmails = {};
  var existingPhones = {};
  
  if (existingData.length <= 1) {
    // Setup headers if sheet is brand new or empty
    var headers = [
      'Date Registered',
      'Student Name',
      'WhatsApp Number',
      'Email Address',
      'Course',
      'Plan Option',
      'Drop-off Reason',
      '1-Click WhatsApp Follow-up',
      'Action (Type "retarget" to Email)',
      'Email Retarget Status'
    ];
    leadSheet.getRange(1, 1, 1, headers.length).setValues([headers])
      .setFontWeight('bold')
      .setBackground('#1e293b')
      .setFontColor('#ffffff');
    leadSheet.setColumnWidth(8, 250);
    leadSheet.setColumnWidth(9, 230);
    leadSheet.setColumnWidth(10, 200);
  } else {
    for (var e = 1; e < existingData.length; e++) {
      var exPhone = String(existingData[e][2] || '').replace(/[\+\s\-\(\)]/g, '');
      var exEmail = String(existingData[e][3] || '').trim().toLowerCase();
      if (exEmail) existingEmails[exEmail] = e + 1; // row number in sheet
      if (exPhone) existingPhones[exPhone] = e + 1;
    }
  }

  // 2. Map Students
  var stuData = stuSheet.getDataRange().getValues();
  var stuMap = {};
  for (var s = 1; s < stuData.length; s++) {
    stuMap[stuData[s][0]] = {
      name: stuData[s][1],
      whatsapp: String(stuData[s][2] || ''),
      email: String(stuData[s][3] || '').trim().toLowerCase(),
      city: stuData[s][4]
    };
  }

  // 3. Map Captured Payments
  var payData = paySheet.getDataRange().getValues();
  var paidRegIds = {};
  for (var p = 1; p < payData.length; p++) {
    if (payData[p][6] === 'captured' && payData[p][1]) {
      paidRegIds[payData[p][1]] = true;
    }
  }

  // 4. Scan Registrations for genuine new unpaid leads
  var regData = regSheet.getDataRange().getValues();
  var newRows = [];
  var newFormulas = [];
  var updatedConversions = 0;

  for (var r = 1; r < regData.length; r++) {
    var regId = regData[r][0];
    var stuId = regData[r][2];
    var course = regData[r][3];
    var plan = regData[r][4];
    var date = regData[r][6] ? String(regData[r][6]).slice(0, 10) : '';
    var status = String(regData[r][8] || '').trim().toLowerCase();
    var isPaid = (paidRegIds[regId] || status === 'confirmed' || status === 'paid');

    var stu = stuMap[stuId];
    if (!stu) continue;

    var cleanPhone = stu.whatsapp.replace(/[\+\s\-\(\)]/g, '');
    var email = stu.email;

    // FILTER OUT JUNK: Must have a valid email with '@' OR a valid phone (at least 10 digits)
    if ((!email || email.indexOf('@') < 0) && (!cleanPhone || cleanPhone.length < 10)) {
      continue; // Skip useless junk records with no contact info!
    }

    // Check if this student is already in Leads sheet
    var existingRow = (email && existingEmails[email]) || (cleanPhone && existingPhones[cleanPhone]);
    if (existingRow) {
      if (isPaid) {
        var currentStatus = String(leadSheet.getRange(existingRow, 10).getValue() || '');
        if (currentStatus.indexOf('Converted') < 0) {
          leadSheet.getRange(existingRow, 10).setValue('🎉 Converted (Paid)');
          leadSheet.getRange(existingRow, 9).setValue(''); // clear action
          updatedConversions++;
        }
      }
      continue; // Already in the sheet, do NOT duplicate!
    }

    // Only add if specifically 'pending_payment' or 'waitlisted'
    // If you marked them 'confirmed', 'paid', 'ignore', 'cancelled', etc., they will NOT be retargeted!
    var shouldRetarget = (!isPaid && (status === 'pending_payment' || status === 'waitlisted'));
    if (shouldRetarget) {
      var courseTitle = course === 'gita' ? 'Bhagavad Gita Course' : 'Practical AI Course';
      var courseCode = course === 'gita' ? 'gita' : 'ai';
      var reasonLabel = (status === 'waitlisted') ? 'Waitlisted (Batch Full)' : 'Payment Abandoned (Incomplete)';

      newRows.push([
        date,
        stu.name || 'Seeker',
        stu.whatsapp,
        stu.email,
        courseTitle,
        plan,
        reasonLabel,
        '', // Col H: formula
        '', // Col I: action
        'Ready' // Col J: status
      ]);

      var textMsg = (status === 'waitlisted')
        ? 'Hare Krishna ' + (stu.name || 'Seeker') + ' Ji! 🙏 Good news: A fresh seat is now open for you in our upcoming ' + courseTitle + '. Complete your enrollment here to join the live batch: https://krishnadivinity.in/registration.html?course=' + courseCode
        : 'Hare Krishna ' + (stu.name || 'Seeker') + ' Ji! 🙏 We noticed you started registering for the ' + courseTitle + ' on Krishna Divinity, but your payment was not completed. If you faced any issue with UPI or card, you can complete it easily here: https://krishnadivinity.in/registration.html?course=' + courseCode + ' or let us know if you need any assistance!';

      var linkFormula = cleanPhone ? '=HYPERLINK("https://wa.me/' + cleanPhone + '?text=' + encodeURIComponent(textMsg) + '", "📲 Follow up with ' + (stu.name || 'Seeker').replace(/"/g, '') + '")' : 'No Phone';
      newFormulas.push(linkFormula);

      // Track to avoid duplicates in the same run
      if (email) existingEmails[email] = true;
      if (cleanPhone) existingPhones[cleanPhone] = true;
    }
  }

  // 5. Append only genuinely new rows to the bottom
  if (newRows.length > 0) {
    var startRow = leadSheet.getLastRow() + 1;
    leadSheet.getRange(startRow, 1, newRows.length, 10).setValues(newRows);
    for (var f = 0; f < newFormulas.length; f++) {
      leadSheet.getRange(startRow + f, 8).setFormula(newFormulas[f]);
    }
    leadSheet.getRange(startRow, 8, newRows.length, 1).setFontColor('#0369a1').setFontWeight('bold');
    leadSheet.getRange(startRow, 9, newRows.length, 1).setBackground('#fef3c7');
  }

  var msg = 'Refreshed: Added ' + newRows.length + ' new leads. Updated ' + updatedConversions + ' paid conversions.';
  Logger.log(msg);
  try {
    SpreadsheetApp.getActiveSpreadsheet().toast(msg, 'Leads Refreshed', 5);
  } catch (t) {}
}

// Backward-compatible alias
function setupRetargetingSheet() {
  refreshRetargetingSheet();
}

/**
 * Adds a custom menu directly into the Google Sheet top bar.
 */
function onOpen() {
  try {
    var ui = SpreadsheetApp.getUi();
    ui.createMenu('⚡ Krishna Divinity Admin')
      .addItem('▶ 1. Fix All Confirmed Recordings to ACTIVE', 'fixAllConfirmedRecordingsAccess')
      .addSeparator()
      .addItem('📧 2. Send Emails to Marked Rows ("retarget")', 'sendRetargetEmailsForMarkedRows')
      .addItem('🔄 3. Refresh Leads & Retargeting Sheet', 'refreshRetargetingSheet')
      .addSeparator()
      .addItem('📨 4. Send Confirmation Emails to Old Paid Students', 'sendConfirmationEmailsToOldPaidStudents')
      .addToUi();

    if (typeof sendBatchZoomLink === 'function' || typeof autoHealConfirmedStudents === 'function') {
      var waMenu = ui.createMenu('🕉️ Krishna Divinity WhatsApp');
      if (typeof autoHealConfirmedStudents === 'function') {
        waMenu.addItem('⚡ Fix & Activate All Confirmed Students', 'autoHealConfirmedStudents');
      }
      if (typeof enableAutoHealTrigger === 'function') {
        waMenu.addItem('⏰ Enable 5-Min Auto-Heal Trigger', 'enableAutoHealTrigger');
      }
      if (typeof sendBatchZoomLink === 'function') {
        waMenu.addSeparator();
        waMenu.addItem('🚀 Send 50 Zoom Links', 'sendBatchZoomLink');
      }
      waMenu.addToUi();
    }

    if (typeof autoHealConfirmedStudents === 'function') {
      autoHealConfirmedStudents();
    }
  } catch (e) {
    // onOpen may run in contexts where getUi is not available
  }
}

/**
 * PERMANENT AUTOMATION: Simple onEdit trigger
 * Automatically switches Column 10 (whatsapp_status) and Column 11 (recordings_access) to 'active' whenever
 * any row in 'Registrations' has Column 9 (status) set to 'confirmed' or 'paid'.
 */
function onEdit(e) {
  try {
    if (!e || !e.range) return;
    var sheet = e.range.getSheet();
    if (sheet.getName() === 'Registrations' && e.range.getColumn() === 9) {
      var val = String(e.range.getValue() || '').trim().toLowerCase();
      if (val === 'confirmed' || val === 'paid') {
        sheet.getRange(e.range.getRow(), 10).setValue('active');
        sheet.getRange(e.range.getRow(), 11).setValue('active');
        Logger.log('Auto-activated whatsapp_status & recordings_access for row ' + e.range.getRow());
      }
    }
  } catch(err) {}
}

/**
 * 1-Click Repair Function: Scans entire 'Registrations' tab and sets
 * whatsapp_status = 'active' and recordings_access = 'active' for every confirmed / paid student.
 */
function fixAllConfirmedRecordingsAccess() {
  var settings = PropertiesService.getScriptProperties();
  var sheetId = (settings && settings.getProperty('SPREADSHEET_ID')) || '1PgupS-wlHJcqDAsP8HskS9YMysHL2Mqf8yyy2QAK3dA';
  var book = null;
  try { book = SpreadsheetApp.getActiveSpreadsheet(); } catch(e) {}
  if (!book) book = SpreadsheetApp.openById(sheetId);
  var regSheet = book.getSheetByName('Registrations');
  if (!regSheet) return 0;

  var data = regSheet.getDataRange().getDisplayValues();
  var fixed = 0;
  for (var i = 1; i < data.length; i++) {
    var status = String(data[i][8] || '').trim().toLowerCase();
    var whatsapp = String(data[i][9] || '').trim().toLowerCase();
    var recordings = String(data[i][10] || '').trim().toLowerCase();
    if (status === 'confirmed' || status === 'paid') {
      if (whatsapp !== 'active') {
        regSheet.getRange(i + 1, 10).setValue('active');
        fixed++;
      }
      if (recordings !== 'active') {
        regSheet.getRange(i + 1, 11).setValue('active');
        fixed++;
      }
    }
  }
  Logger.log('✅ Successfully fixed ' + fixed + ' confirmed students to active');
  return fixed;
}

/**
 * Run this ONCE in the Apps Script editor to enable automatic instant email sending
 * whenever you type 'retarget' in Column I!
 * This converts the restricted simple trigger into an authorized Installable Trigger.
 */
function installRetargetTrigger() {
  var triggers = ScriptApp.getProjectTriggers();
  for (var i = 0; i < triggers.length; i++) {
    if (triggers[i].getHandlerFunction() === 'handleRetargetEdit') {
      ScriptApp.deleteTrigger(triggers[i]);
    }
  }
  ScriptApp.newTrigger('handleRetargetEdit')
    .forSpreadsheet(SpreadsheetApp.getActiveSpreadsheet())
    .onEdit()
    .create();
  Logger.log('✅ Installable Retarget Trigger installed successfully! Real-time typing is now authorized.');
}

/**
 * Authorized Installable Trigger Handler:
 * Fires automatically when you edit cells in Google Sheets.
 * Because this runs as an installable trigger, MailApp.sendEmail is fully authorized!
 */
function handleRetargetEdit(e) {
  if (!e || !e.range) return;
  var sheet = e.range.getSheet();
  if (sheet.getName() !== 'Leads & Retargeting') return;
  
  var row = e.range.getRow();
  var col = e.range.getColumn();
  if (row <= 1 || col !== 9) return; // Column I is Col 9

  var val = String(e.value || '').trim().toLowerCase();
  if (val === 'retarget' || val === 'send' || val === 'yes') {
    var rowValues = sheet.getRange(row, 1, 1, 8).getValues()[0];
    var studentName = rowValues[1];
    var email = rowValues[3];
    var course = String(rowValues[4] || '').toLowerCase().indexOf('ai') >= 0 ? 'ai' : 'gita';
    var isWaitlisted = String(rowValues[6] || '').toLowerCase().indexOf('waitlist') >= 0;

    if (email && email.indexOf('@') > 0) {
      try {
        sendRecoveryEmail_(studentName, email, course, isWaitlisted);
        // Wipe trigger cell back to blank
        e.range.setValue('');
        // Mark status in Column J
        sheet.getRange(row, 10).setValue('✅ Sent: ' + Utilities.formatDate(new Date(), 'Asia/Kolkata', 'd MMM, hh:mm a'));
      } catch (err) {
        sheet.getRange(row, 10).setValue('❌ Error: ' + err.message);
      }
    } else {
      e.range.setValue('');
      sheet.getRange(row, 10).setValue('⚠️ No valid email');
    }
  }
}

/**
 * Batch Retargeting Runner:
 * Can be clicked from Google Sheet menu '🚀 Retargeting' -> '📧 Send Emails to Marked Rows'.
 * Processes all rows in 'Leads & Retargeting' where Column I has 'retarget' or 'send'.
 */
function sendRetargetEmailsForMarkedRows() {
  var settings = PropertiesService.getScriptProperties();
  var sheetId = (settings && settings.getProperty('SPREADSHEET_ID')) || '1PgupS-wlHJcqDAsP8HskS9YMysHL2Mqf8yyy2QAK3dA';
  var book = SpreadsheetApp.openById(sheetId);
  var sheet = book.getSheetByName('Leads & Retargeting');
  if (!sheet) return;

  var data = sheet.getDataRange().getValues();
  var sentCount = 0;

  for (var r = 1; r < data.length; r++) {
    var action = String(data[r][8] || '').trim().toLowerCase(); // Col I
    if (action === 'retarget' || action === 'send' || action === 'yes') {
      var studentName = data[r][1];
      var email = data[r][3];
      var course = String(data[r][4] || '').toLowerCase().indexOf('ai') >= 0 ? 'ai' : 'gita';
      var isWaitlisted = String(data[r][6] || '').toLowerCase().indexOf('waitlist') >= 0;

      if (email && email.indexOf('@') > 0) {
        try {
          sendRecoveryEmail_(studentName, email, course, isWaitlisted);
          sheet.getRange(r + 1, 9).setValue(''); // wipe Col I
          sheet.getRange(r + 1, 10).setValue('✅ Sent: ' + Utilities.formatDate(new Date(), 'Asia/Kolkata', 'd MMM, hh:mm a'));
          sentCount++;
        } catch (err) {
          sheet.getRange(r + 1, 10).setValue('❌ Error: ' + err.message);
        }
      } else {
        sheet.getRange(r + 1, 9).setValue('');
        sheet.getRange(r + 1, 10).setValue('⚠️ No valid email');
      }
    }
  }

  Logger.log('Processed marked rows. Sent: ' + sentCount);
  try {
    SpreadsheetApp.getActiveSpreadsheet().toast('Sent retarget emails to ' + sentCount + ' students!', 'Done', 5);
  } catch (e) {}
}

/**
 * Sends a personalized course recovery email to students who dropped off before paying or got waitlisted.
 */
function sendRecoveryEmail_(name, email, courseCode, isWaitlisted) {
  if (!email || typeof MailApp === 'undefined') return;
  var isAi = (courseCode === 'ai');
  var courseTitle = isAi ? 'Practical AI Course (3 Months Live + Recordings)' : 'Bhagavad Gita Foundation Course (Lifetime Access)';
  var checkoutUrl = 'https://krishnadivinity.in/registration.html?course=' + (isAi ? 'ai' : 'gita');
  var subject = isWaitlisted 
    ? '🌸 Seat Available: Join Your ' + courseTitle + ' | Krishna Divinity'
    : '🌸 Complete Your Enrollment for ' + courseTitle + ' | Krishna Divinity';

  var headline = isWaitlisted
    ? 'Good news! A fresh seat is now open for you in our upcoming batch.'
    : 'We noticed you started registering for your course, but your payment was not completed.';

  var actionText = isWaitlisted ? 'Claim Your Seat & Unlock Course' : 'Complete Your Payment & Unlock Course';

  var htmlBody = '<!DOCTYPE html>'
    + '<html>'
    + '<body style="margin:0;padding:20px 0;background-color:#f9fafb;font-family:-apple-system,BlinkMacSystemFont,\'Segoe UI\',Roboto,sans-serif;color:#1f2937;">'
    + '<div style="max-width:580px;margin:0 auto;background:#ffffff;border-radius:12px;border:1px solid #e5e7eb;overflow:hidden;box-shadow:0 4px 6px rgba(0,0,0,0.05);">'
    + '  <div style="background:linear-gradient(135deg,#92400e,#b45309);padding:24px;text-align:center;color:#ffffff;">'
    + '    <h1 style="margin:0;font-size:22px;font-weight:700;">KRISHNA DIVINITY</h1>'
    + '    <p style="margin:4px 0 0;font-size:13px;opacity:0.9;">Ancient Wisdom &bull; Modern Skills</p>'
    + '  </div>'
    + '  <div style="padding:26px 24px;">'
    + '    <p style="font-size:16px;margin-top:0;"><strong>Hare Krishna ' + (name || 'Seeker') + ' Ji, 🙏</strong></p>'
    + '    <p style="color:#4b5563;font-size:15px;line-height:1.6;">' + headline + '</p>'
    + '    <div style="background:#fdfaf3;border:1px solid #fde68a;border-radius:8px;padding:16px 20px;margin:20px 0;">'
    + '      <h3 style="margin:0 0 6px;color:#92400e;font-size:15px;">Course: ' + courseTitle + '</h3>'
    + '      <p style="margin:0;font-size:14px;color:#78350f;">Includes live Zoom classes, full recordings access for 3 months, PDF study notes, and private Telegram community.</p>'
    + '    </div>'
    + '    <div style="text-align:center;margin:26px 0;">'
    + '      <a href="' + checkoutUrl + '" style="display:inline-block;background:#b45309;color:#ffffff;text-decoration:none;padding:13px 30px;border-radius:7px;font-weight:700;font-size:15px;box-shadow:0 2px 5px rgba(180,83,9,0.3);">' + actionText + ' &rarr;</a>'
    + '    </div>'
    + '    <p style="font-size:13px;color:#6b7280;line-height:1.5;">If you faced any issues during checkout (UPI, GPay, Card) or need help with batch timing, simply reply to this email or WhatsApp us at <a href="https://wa.me/917356052212" style="color:#b45309;font-weight:600;">+91 73560 52212</a>.</p>'
    + '    <p style="font-size:13px;color:#9ca3af;margin-top:20px;margin-bottom:0;">Warm regards,<br><strong style="color:#4b5563;">Rohini Suta Dasa</strong><br>Krishna Divinity</p>'
    + '  </div>'
    + '</div>'
    + '</body>'
    + '</html>';

  var plainBody = 'Hare Krishna ' + (name || 'Seeker') + ' Ji,\n\n'
    + headline + '\n\n'
    + 'Course: ' + courseTitle + '\n'
    + 'Click here to complete your enrollment:\n' + checkoutUrl + '\n\n'
    + 'Need help? WhatsApp us at +91 73560 52212.\n\nWarm regards,\nKrishna Divinity Team';

  MailApp.sendEmail({
    to: email,
    subject: subject,
    body: plainBody,
    htmlBody: htmlBody,
    name: 'Krishna Divinity'
  });
}

/**
 * Quick Test Function:
 * Sends sample confirmation emails directly to your Gmail inbox
 * so you can inspect the layout, buttons, and verify both Telegram links.
 * In Apps Script editor: select 'testSendConfirmationEmail' and click 'Run'.
 */
function testSendConfirmationEmail() {
  // Enter your email address here where you want to receive the test emails:
  var myEmail = 'rohinisutadas@gmail.com';
  
  // 1. Send Test AI Course Confirmation Email
  sendConfirmationEmail_(
    { full_name: 'Test Student (AI)', email: myEmail },
    { registration_id: 'REG-TEST-AI', course: 'ai', plan: 'ai-3m', batch_id: 'BATCH-AI-01' },
    { batch_id: 'BATCH-AI-01', start_at: '2026-11-22T18:00:00+05:30', instructor: 'Rohini Suta Dasa', schedule: 'Sunday 6:00 PM IST' },
    { amount_inr: 110, provider_payment_id: 'pay_test_ai_sample' }
  );
  
  // 2. Send Test Gita Course Confirmation Email
  sendConfirmationEmail_(
    { full_name: 'Test Student (Gita)', email: myEmail },
    { registration_id: 'REG-TEST-GITA', course: 'gita', plan: 'gita-lifetime', batch_id: 'BATCH-GITA-01' },
    { batch_id: 'BATCH-GITA-01', start_at: '2026-11-22T18:00:00+05:30', instructor: 'Rohini Suta Dasa', schedule: 'Sunday 6:00 PM IST' },
    { amount_inr: 108, provider_payment_id: 'pay_test_gita_sample' }
  );
  
  Logger.log('Both AI and Gita test confirmation emails sent to: ' + myEmail);
}

/**
 * 1-Click Backfill for Old Paid Students:
 * Sends the enrollment confirmation email (with Portal & Paid Telegram links)
 * to all previously confirmed/paid students who have not yet been sent a backfill email.
 * Safe to re-run: tracks sent registration_ids in ScriptProperties and respects MailApp daily quota.
 */
function sendConfirmationEmailsToOldPaidStudents() {
  var settings = PropertiesService.getScriptProperties();
  var sheetId = (settings && settings.getProperty('SPREADSHEET_ID')) || '1PgupS-wlHJcqDAsP8HskS9YMysHL2Mqf8yyy2QAK3dA';
  var book = null;
  try { book = SpreadsheetApp.getActiveSpreadsheet(); } catch (e) {}
  if (!book) book = SpreadsheetApp.openById(sheetId);

  var regSheet = book.getSheetByName('Registrations');
  var stuSheet = book.getSheetByName('Students');
  var paySheet = book.getSheetByName('Payments');
  var batchSheet = book.getSheetByName('Batches');
  if (!regSheet || !stuSheet) return;

  function sheetToObjects(sheet) {
    if (!sheet) return [];
    var values = sheet.getDataRange().getDisplayValues();
    if (values.length <= 1) return [];
    var headers = values[0];
    return values.slice(1).filter(function(r) { return r[0]; }).map(function(row) {
      var obj = {};
      headers.forEach(function(h, idx) { obj[h] = row[idx] || ''; });
      return obj;
    });
  }

  var regs = sheetToObjects(regSheet);
  var students = sheetToObjects(stuSheet);
  var payments = sheetToObjects(paySheet);
  var batches = sheetToObjects(batchSheet);

  var stuMap = {};
  students.forEach(function(s) { stuMap[s.student_id] = s; });
  var payMap = {};
  payments.forEach(function(p) {
    if (p.registration_id && String(p.status).toLowerCase() === 'captured') {
      payMap[p.registration_id] = p;
    }
  });
  var batchMap = {};
  batches.forEach(function(b) { batchMap[b.batch_id] = b; });

  var sentRaw = settings.getProperty('BACKFILL_SENT_REG_IDS') || '';
  var sentSet = {};
  sentRaw.split(',').forEach(function(id) { if (id) sentSet[id] = true; });

  var sentCount = 0;
  var skippedCount = 0;
  var quotaStopped = false;

  for (var i = 0; i < regs.length; i++) {
    var reg = regs[i];
    var status = String(reg.status || '').trim().toLowerCase();
    if (status !== 'confirmed' && status !== 'paid') continue;
    if (sentSet[reg.registration_id]) {
      skippedCount++;
      continue;
    }

    var stu = stuMap[reg.student_id];
    var email = stu && stu.email ? String(stu.email).trim() : '';
    if (!email || email.indexOf('@') < 1 || email.indexOf('@krishnadivinity.in') > 0 || email === 'test@example.com') {
      skippedCount++;
      continue;
    }

    if (MailApp.getRemainingDailyQuota() <= 2) {
      quotaStopped = true;
      break;
    }

    var pay = payMap[reg.registration_id] || {
      amount_inr: Number(reg.amount_due_inr) || (reg.course === 'gita' ? 108 : 110),
      provider_payment_id: 'Confirmed'
    };
    var batch = batchMap[reg.batch_id] || null;

    try {
      sendConfirmationEmail_(stu, reg, batch, pay);
      sentSet[reg.registration_id] = true;
      sentCount++;
    } catch (err) {
      Logger.log('Failed for ' + email + ' (' + reg.registration_id + '): ' + err);
    }
  }

  settings.setProperty('BACKFILL_SENT_REG_IDS', Object.keys(sentSet).join(','));
  var summary = 'Sent: ' + sentCount + ' | Skipped/Already sent: ' + skippedCount + ' | Remaining daily quota: ' + MailApp.getRemainingDailyQuota() + (quotaStopped ? ' (Stopped early due to daily quota)' : '');
  Logger.log(summary);
  try {
    SpreadsheetApp.getActiveSpreadsheet().toast(summary, 'Old Paid Students Backfill', 8);
  } catch (e) {}
}

