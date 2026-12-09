// Resets the fake backend to a scenario. SCENARIO is a JSON string of BackendOptions.
const res = http.post('http://127.0.0.1:54321/__scenario', {
  headers: { 'Content-Type': 'application/json' },
  body: typeof SCENARIO === 'undefined' ? '{}' : SCENARIO,
});
if (res.status !== 200) throw new Error('fake backend not reachable: ' + res.status);
