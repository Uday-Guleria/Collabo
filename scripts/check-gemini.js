import { config } from '../server/config/env.js';
import { generateText } from '../server/services/ai/gemini.js';

const { geminiKey, geminiBaseUrl, textModel } = config.ai;

async function checkModel(model) {
  const start = Date.now();
  const seconds = () => ((Date.now() - start) / 1000).toFixed(1);
  let response;
  try {
    response = await fetch(geminiBaseUrl + '/models/' + encodeURIComponent(model), {
      headers: { 'x-goog-api-key': geminiKey },
      signal: AbortSignal.timeout(10000)
    });
    if (!response.ok) {
      console.log(model + ' lookup: HTTP ' + response.status + ' after ' + seconds() + 's.');
      return response.status === 404 ? 'model' : 'stop';
    }
    const metadata = await response.json();
    if (!metadata.supportedGenerationMethods?.includes('generateContent')) {
      console.log(model + ' does not advertise generateContent.');
      return 'model';
    }
  } catch (error) {
    console.log('Model lookup failed after ' + seconds() + 's: ' + (error.cause?.code || error.name));
    return 'stop';
  }
  console.log(model + ' lookup OK in ' + seconds() + 's. Sending a one-word test (20s deadline).');
  // These settings affect only this diagnostic process.
  config.ai.textModel = model;
  config.ai.textTimeoutMs = 20000;
  try {
    await generateText({ system: 'Answer briefly.', contents: [{ role: 'user', parts: [{ text: 'Reply OK.' }] }] });
    console.log(model + ' answered. Total elapsed: ' + seconds() + 's.');
    return 'ok';
  } catch (error) {
    console.log(model + ' generation failed: ' + error.code + ' after ' + seconds() + 's total.');
    return ['timeout', 'unavailable', 'misconfigured'].includes(error.code) ? 'model' : 'stop';
  }
}

if (!geminiKey) {
  console.log('Set GEMINI_API_KEY in server/.env.');
  process.exitCode = 1;
} else {
  let result = await checkModel(textModel);
  const alternate = 'gemini-3.1-flash-lite';
  if (result === 'model' && textModel !== alternate) {
    console.log('Comparing with ' + alternate + ' using the same key.');
    result = await checkModel(alternate);
    if (result === 'ok') console.log('To use the working model, set GEMINI_TEXT_MODEL=' + alternate + ' in server/.env and restart the backend.');
  }
  if (result !== 'ok') process.exitCode = 1;
}
