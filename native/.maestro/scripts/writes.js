// Reads what the app saved. Sets output.writes (array) and output.count(table).
const res = http.get('http://127.0.0.1:54321/__writes');
const writes = json(res.body);
output.writes = writes;
output.tables = writes.map(w => w.table).join(',');
// "table:METHOD" pairs, e.g. "scores:POST,scores:DELETE,rpc/finish_round:POST"
output.calls = writes.map(w => w.table + ':' + w.method).join(',');
