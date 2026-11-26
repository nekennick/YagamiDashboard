const fs = require('node:fs');
const WebSocket = require('/app/node_modules/ws');
const jobId = '019f5e3b-01fa-78e1-8251-e07772e05192';
const marker = '[Lịch xe cập nhật 24/11/2026]';
const instruction = `${marker}
Lịch giao đã được anh Khoa duyệt từ tab CHUYẾN XE, B1:I31, link lịch xe trong deliveryScheduleSource. Đọc knowledge base mới nhất trước mỗi lượt.
KH000221 (Yagami Phước Thiền) và KH000222 (Chiba Phước Thiền) giữ kho phụ trách BINH_DUONG nhưng xe CAO_LANH giao THỨ 3. Áp dụng rules.deliveryWarehouseOverrides để xếp nhóm theo lịch và chưa đặt; nhu cầu tồn kho vẫn đối chiếu theo kho trên phiếu.
Dùng bộ tạo báo cáo scripts/kv_morning_report.py trong workspace nhóm /app/workspace/quan-ly-kim/zlo-ql-kim/group_zlo-ql-kim_6244108299423959453 để đồng bộ mới, tạo và đọc outputs/morning-report.txt cùng outputs/morning-report.json. Không dùng lại lịch trong lịch sử hội thoại; không tính KHO BD (HÀNG ĐÔNG), KHO BD (SÚP) là chi nhánh.`;
const token = process.env.GOCLAW_GATEWAY_TOKEN || fs.readFileSync(process.env.GOCLAW_GATEWAY_TOKEN_FILE, 'utf8').trim();
const socket = new WebSocket(process.env.GOCLAW_WS_URL || 'ws://goclaw:18790/ws');
const pending = new Map();
const timer = setTimeout(() => { console.error('GoClaw timeout'); socket.terminate(); process.exitCode = 1; }, 15000);
let counter = 0;
function rpc(method, params) {
  return new Promise((resolve, reject) => {
    const id = `route-update-${++counter}`;
    pending.set(id, { resolve, reject });
    socket.send(JSON.stringify({ type: 'req', id, method, params }));
  });
}
socket.on('message', (raw) => {
  const message = JSON.parse(raw.toString());
  const request = pending.get(message.id);
  if (!request) return;
  pending.delete(message.id);
  if (message.ok) request.resolve(message.payload);
  else request.reject(new Error(message.error?.message || 'GoClaw rejected request'));
});
socket.on('open', async () => {
  try {
    await rpc('connect', { token, protocol: 3, user_id: 'yagami-dashboard' });
    const before = (await rpc('cron.list', { includeDisabled: true })).jobs.find(job => job.id === jobId);
    if (!before || before.payload?.kind !== 'agent_turn') throw new Error('Unexpected report job');
    fs.writeFileSync('/tmp/delivery-cron-before.json', JSON.stringify(before, null, 2));
    if (process.argv.includes('--apply')) {
      const original = before.payload.message.split(`\n\n${marker}`)[0];
      await rpc('cron.update', { jobId, patch: { message: `${original}\n\n${instruction}` } });
      const after = (await rpc('cron.list', { includeDisabled: true })).jobs.find(job => job.id === jobId);
      for (const field of ['schedule', 'enabled', 'deliver', 'deliverChannel', 'deliverTo', 'agentId']) {
        if (JSON.stringify(before[field]) !== JSON.stringify(after[field])) throw new Error(`Unexpected change: ${field}`);
      }
      if (!after.payload.message.endsWith(instruction)) throw new Error('New instructions missing');
      fs.writeFileSync('/tmp/delivery-cron-after.json', JSON.stringify(after, null, 2));
    }
    console.log(JSON.stringify({ jobId, enabled: before.enabled, schedule: before.schedule, deliver: before.deliver, nextRunAtMs: before.state?.nextRunAtMs, applied: process.argv.includes('--apply') }));
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  } finally {
    clearTimeout(timer);
    socket.close();
  }
});
socket.on('error', (error) => { clearTimeout(timer); console.error(error.message); process.exitCode = 1; });
