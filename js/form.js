'use strict';
const form = document.querySelector('#orderForm');
if (form) {
  const status = document.querySelector('#formSuccess');
  const submit = form.querySelector('[type=submit]');
  form.addEventListener('submit', async event => {
    event.preventDefault();
    if (submit.disabled || !form.reportValidity()) return;
    const data = new FormData(form);
    const contacts = String(data.get('contacts')).trim();
    status.hidden = false;
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(contacts) && !(/^\+?[\d\s()-]+$/.test(contacts) && contacts.replace(/\D/g,'').length >= 7)) {
      status.textContent = 'Введите корректный телефон или email.';
      form.elements.contacts.focus(); return;
    }
    if (!databaseConfig.url || !databaseConfig.key) { status.textContent = 'База данных пока не подключена.'; return; }
    submit.disabled = true;
    status.textContent = 'Отправляем заявку…';
    try {
      const response = await fetch(`${databaseConfig.url.replace(/\/$/,'')}/rest/v1/orders`, {
        method:'POST', headers:{apikey:databaseConfig.key,'Content-Type':'application/json',Prefer:'return=minimal'},
        body:JSON.stringify({name:String(data.get('name')).trim(),contacts,work_type:data.get('workType'),message:String(data.get('message')).trim(),consent:data.get('consent') === 'on'})
      });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      form.reset(); status.textContent = 'Спасибо! Ваша заявка сохранена.';
    } catch (error) { status.textContent = 'Не удалось отправить заявку. Попробуйте позже.'; console.error(error); }
    finally { submit.disabled = false; }
  });
}
