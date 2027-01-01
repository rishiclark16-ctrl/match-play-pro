// Another group saves a score on the fake backend, which pushes the tournament's
// live broadcast like production does. Env: PLAYER, HOLE, STROKES.
const res = http.post('http://127.0.0.1:54321/__score', {
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ player_id: PLAYER, hole_number: Number(HOLE), strokes: Number(STROKES) }),
});
if (res.status !== 200) throw new Error('score push failed: ' + res.status);
output.pushed = json(res.body).pushed;
