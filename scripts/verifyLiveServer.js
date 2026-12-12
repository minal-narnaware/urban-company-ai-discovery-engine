import { spawn } from 'node:child_process';

function wait(ms) {
  return new Promise(r => setTimeout(r, ms));
}

async function runVerification() {
  const port = 3011;
  const serverProc = spawn(process.execPath, ['server/index.js'], {
    env: { ...process.env, PORT: String(port) },
    stdio: ['ignore', 'pipe', 'pipe'],
  });

  let stdout = '';
  let stderr = '';
  serverProc.stdout.on('data', d => { stdout += d.toString(); });
  serverProc.stderr.on('data', d => { stderr += d.toString(); });

  try {
    // Poll until server is listening (up to 5s)
    let healthy = false;
    for (let i = 0; i < 25; i++) {
      try {
        const res = await fetch(`http://127.0.0.1:${port}/health`);
        if (res.ok) {
          const h = await res.json();
          console.log('HEALTH:', JSON.stringify(h));
          healthy = true;
          break;
        }
      } catch {
        await wait(200);
      }
    }

    if (!healthy) {
      throw new Error(`Server failed to start on port ${port}. stderr=${stderr} stdout=${stdout}`);
    }

    const htmlRes = await fetch(`http://127.0.0.1:${port}/`);
    const html = await htmlRes.text();
    console.log('FRONTEND SERVED:', htmlRes.status, html.includes('<div id="root"></div>'));

    const dashRes = await fetch(`http://127.0.0.1:${port}/api/dashboard`);
    const dash = await dashRes.json();
    console.log('DASHBOARD TOTALS:', JSON.stringify(dash.metrics.totals));
    console.log('COVERAGE:', JSON.stringify(dash.metrics.research_coverage));
    console.log('VALIDATION:', JSON.stringify(dash.metrics.validation));

    const srcRes = await fetch(`http://127.0.0.1:${port}/api/sources`);
    const src = await srcRes.json();
    console.log('SOURCES COUNT:', src.sources.length);

    const evRes = await fetch(`http://127.0.0.1:${port}/api/evidence-log`);
    const ev = await evRes.json();
    console.log('EVIDENCE LOG ENTRIES:', ev.entries.length, 'AGREEMENT:', ev.metrics.agreement_rate_pct + '%');

    const surveyRes = await fetch(`http://127.0.0.1:${port}/api/surveys`);
    const survey = await surveyRes.json();
    console.log('SURVEYS EMPTY STATE:', survey.total_stored, 'HAS_DATA:', survey.analysis?.comparison_with_public?.has_survey_data);
  } finally {
    serverProc.kill('SIGINT');
  }
}

runVerification().catch(err => {
  console.error(err);
  process.exit(1);
});
