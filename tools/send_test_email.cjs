const GOOGLE_SCRIPT_URL = 'https://script.google.com/macros/s/AKfycbxYW7SdRQx28bIUgyTxWcD57ti-OvcunMmNW_X75XaPoG1Ukx3_wrE0wPCrl_iXNDO_7w/exec';
const REGISTRATION_SECRET = 'Kd_RegSecret_2026_9x8f7a6b5c4d3e2f1';

const targetEmail = process.argv[2] || 'rohinisutadas@gmail.com';
const course = process.argv[3] || 'ai'; // 'ai' or 'gita'

async function sendTest() {
  console.log(`Triggering test confirmation email for ${course.toUpperCase()} to: ${targetEmail}...`);
  try {
    const res = await fetch(GOOGLE_SCRIPT_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({
        secret: REGISTRATION_SECRET,
        action: 'sendTestConfirmationEmail',
        email: targetEmail,
        course: course,
        plan: course === 'ai' ? 'ai-3m' : 'gita-lifetime',
        name: 'Rohini Suta Dasa'
      }),
      redirect: 'follow'
    });

    const data = await res.json();
    console.log('Apps Script Response:', data);
    if (data.ok && data.sent) {
      console.log(`✅ Success! Confirmation email sent to ${targetEmail}`);
    } else {
      console.log('Note: If this returns {ok: false}, ensure the updated adapter.gs is deployed in Apps Script.');
    }
  } catch (err) {
    console.error('Error sending test email:', err.message);
  }
}

sendTest();
