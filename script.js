const button = document.getElementById('magicButton');
const message = document.getElementById('message');

button.addEventListener('click', () => {
  message.textContent = 'Nice. Your repo works, and Codex has something real to edit.';
});
