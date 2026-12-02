// Each specimen has its own viewport and native modal top layer. Wait for the frame documents.
window.addEventListener('load', () => {
  for (const section of document.querySelectorAll('.modal-case')) {
    const specimens = [...section.querySelectorAll('iframe')].map(frame => {
      const dialog = frame.contentDocument.querySelector('dialog');
      const status = frame.closest('article').querySelector('[role=status]');
      function update() {
        if (dialog.open) status.textContent = '開いている・表示';
        else status.textContent = dialog.getClientRects().length ? '閉じているのに表示' : '閉じている・非表示';
      }
      dialog.addEventListener('close', update);
      update();
      return {dialog, update};
    });
    for (const button of section.querySelectorAll('[data-action]')) {
      button.disabled = false;
      button.addEventListener('click', () => {
        for (const {dialog, update} of specimens) {
          if (button.dataset.action === 'open') dialog.showModal();
          else dialog.close();
          update();
        }
        button.focus({preventScroll: true});
      });
    }
  }
});
