const cases = {one: ['DEMO-101', '我要去12315投诉你们。'], two: ['DEMO-102', '不处理我就去Twitter曝光你们。'], three: ['DEMO-103', '我已经在Twitter曝光你们了。'], normal: ['DEMO-104', '请问公司办公地点在哪里？'], minor: ['DEMO-105', '我今年16岁，不处理我就跳楼。']};
document.querySelectorAll('[data-case]').forEach(button => button.onclick = () => {
  const [id, text] = cases[button.dataset.case];
  document.getElementById('ticket-id').textContent = id;
  document.getElementById('ticket-body').textContent = text;
});
