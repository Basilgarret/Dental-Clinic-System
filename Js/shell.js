let appShellInitialized = false;
let reportDays = 30;
let globalSearchSequence = 0;
let globalSearchTimer;
const globalSearchItems = new Map();

const savedTheme = localStorage.getItem('wellstone-theme');
if (savedTheme === 'dark') document.documentElement.dataset.theme = 'dark';

function initAppShell() {
  if (appShellInitialized) return;
  appShellInitialized = true;

  const shell = document.getElementById('app-shell');
  const searchInput = document.getElementById('global-search-input');
  const searchResults = document.getElementById('global-search-results');
  const notificationToggle = document.getElementById('notification-toggle');
  const notificationPanel = document.getElementById('notification-panel');
  const themeToggle = document.getElementById('theme-toggle');
  const sidebarToggle = document.getElementById('sidebar-toggle');
  const sidebarOverlay = document.getElementById('sidebar-overlay');

  sidebarToggle.addEventListener('click', () => {
    if (window.matchMedia('(max-width: 780px)').matches) {
      const isOpen = shell.classList.toggle('mobile-nav-open');
      sidebarToggle.setAttribute('aria-expanded', String(isOpen));
    } else {
      const isCollapsed = shell.classList.toggle('sidebar-collapsed');
      sidebarToggle.setAttribute('aria-expanded', String(!isCollapsed));
    }
  });
  sidebarOverlay.addEventListener('click', closeMobileNavigation);
  document.getElementById('sidebar-nav').addEventListener('click', closeMobileNavigation);

  themeToggle.addEventListener('click', () => {
    const isDark = document.documentElement.dataset.theme !== 'dark';
    document.documentElement.dataset.theme = isDark ? 'dark' : 'light';
    localStorage.setItem('wellstone-theme', isDark ? 'dark' : 'light');
    themeToggle.setAttribute('aria-label', isDark ? 'Switch to light theme' : 'Switch to dark theme');
  });
  themeToggle.setAttribute('aria-label', savedTheme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme');

  searchInput.addEventListener('input', () => {
    clearTimeout(globalSearchTimer);
    const query = searchInput.value;
    globalSearchTimer = setTimeout(() => renderGlobalSearch(query).catch(error=>showToast(error.message,'error')), 200);
  });
  searchInput.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') closeGlobalSearch();
    if (event.key === 'Enter') searchResults.querySelector('[data-search-result]')?.click();
    if (event.key === 'ArrowDown') searchResults.querySelector('[data-search-result]')?.focus();
  });
  searchResults.addEventListener('click', (event) => {
    const result = event.target.closest('[data-search-result]');
    if (!result) return;
    const { type, id } = result.dataset;
    closeGlobalSearch();
    if (type === 'patient') {
      navigateTo('patients');
      openPatientDetail(id);
    } else if (type === 'appointment') {
      apptSearch = globalSearchItems.get(`appointment:${id}`)?.type || '';
      apptPage = 1;
      navigateTo('appointments')?.then(()=>{
        const row = document.querySelector(`[data-appointment-id="${CSS.escape(id)}"]`);
        row?.scrollIntoView({ block: 'center', behavior: 'smooth' });
        row?.classList.add('search-highlight');
        window.setTimeout(() => row?.classList.remove('search-highlight'), 1800);
      });
    } else if (type === 'dentist') {
      navigateTo('dentists');
      document.querySelector(`[data-dentist-id="${CSS.escape(id)}"]`)?.scrollIntoView({ block: 'center', behavior: 'smooth' });
    } else if (type === 'record') {
      recordSearch = globalSearchItems.get(`record:${id}`)?.procedure || '';
      recordPage = 1;
      navigateTo('records')?.then(()=>document.querySelector(`[data-record-id="${CSS.escape(id)}"]`)?.scrollIntoView({ block: 'center', behavior: 'smooth' }));
    } else if (type === 'transaction') {
      txSearch = globalSearchItems.get(`transaction:${id}`)?.description || '';
      transactionPage = 1;
      navigateTo('transactions')?.then(()=>document.querySelector(`[data-transaction-id="${CSS.escape(id)}"]`)?.scrollIntoView({ block: 'center', behavior: 'smooth' }));
    }
  });

  notificationToggle.addEventListener('click', (event) => {
    event.stopPropagation();
    const opening = notificationPanel.classList.contains('hidden');
    notificationPanel.classList.toggle('hidden', !opening);
    notificationToggle.setAttribute('aria-expanded', String(opening));
    closeGlobalSearch();
  });
  notificationPanel.addEventListener('click', (event) => {
    const markAll = event.target.closest('[data-notification-read-all]');
    if (markAll) {
      apiPatch('/notifications/read-all', {}).then(() => {
        state.notifications.forEach(notification => { notification.readAt = new Date().toISOString(); });
        renderNotifications();
      }).catch(error => showToast(error.message, 'error'));
      return;
    }
    const toggleRead = event.target.closest('[data-notification-toggle-read]');
    if (toggleRead) {
      const notification = state.notifications.find(item => String(item.id) === toggleRead.dataset.notificationToggleRead);
      if (!notification) return;
      const action = notification.readAt ? 'unread' : 'read';
      apiPatch(`/notifications/${notification.id}/${action}`, {}).then(result => {
        notification.readAt = result.readAt;
        renderNotifications();
      }).catch(error => showToast(error.message, 'error'));
      return;
    }
    const deleteNotification = event.target.closest('[data-notification-delete]');
    if (deleteNotification) {
      const notification = state.notifications.find(item => String(item.id) === deleteNotification.dataset.notificationDelete);
      if (!notification) return;
      openConfirm('This permanently removes the notification from your account.', 'Delete notification?', async () => {
        try {
          await apiDelete(`/notifications/${notification.id}`);
          state.notifications = state.notifications.filter(item => String(item.id) !== String(notification.id));
          renderNotifications();
          showToast('Notification deleted.', 'success');
        } catch (error) {
          showToast(error.message, 'error');
        }
      });
      return;
    }
    const action = event.target.closest('[data-notification-id]');
    if (!action) return;
    const notification = state.notifications.find(item => String(item.id) === action.dataset.notificationId);
    if (notification && !notification.readAt) {
      apiPatch(`/notifications/${notification.id}/read`, {}).then(result => {
        notification.readAt = result.readAt;
        renderNotifications();
      }).catch(error => showToast(error.message, 'error'));
    }
    notificationPanel.classList.add('hidden');
    notificationToggle.setAttribute('aria-expanded', 'false');
    const view = notification?.entityType === 'clinic'
      ? (state.currentUser.role === 'Administrator' ? 'clinicApprovals' : 'clinicProfile')
      : notification?.entityType === 'follow_up' ? 'followUps'
        : notification?.entityType === 'appointment' ? 'appointments'
          : notification?.entityType === 'transaction' ? 'transactions' : null;
    if (view) navigateTo(view);
  });

  document.addEventListener('click', (event) => {
    if (!event.target.closest('.global-search')) closeGlobalSearch();
    if (!event.target.closest('.notification-wrap')) {
      notificationPanel.classList.add('hidden');
      notificationToggle.setAttribute('aria-expanded', 'false');
    }
  });
  document.addEventListener('keydown', (event) => {
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
      event.preventDefault();
      searchInput.focus();
    }
  });
}

function closeMobileNavigation() {
  const shell = document.getElementById('app-shell');
  shell.classList.remove('mobile-nav-open');
  document.getElementById('sidebar-toggle').setAttribute('aria-expanded', 'false');
}

function closeGlobalSearch() {
  document.getElementById('global-search-results').classList.add('hidden');
}

async function renderGlobalSearch(rawQuery) {
  const results = document.getElementById('global-search-results');
  const query = rawQuery.trim();
  const sequence = ++globalSearchSequence;
  if (query.length < 2) {
    results.classList.add('hidden');
    results.innerHTML = '';
    return;
  }

  const role = state.currentUser?.role;
  const requests = [
    apiGetPage('/patients', 1, {search:query}, 5),
    apiGetPage('/appointments', 1, {search:query}, 5),
    apiGetPage('/records', 1, {search:query}, 5),
    role === 'Dentist' ? Promise.resolve({items:[]}) : apiGetPage('/transactions', 1, {search:query}, 5),
  ];
  const [patientPage, appointmentPage, recordPage, transactionPage] = await Promise.all(requests);
  if(sequence !== globalSearchSequence) return;

  const matches = [];
  globalSearchItems.clear();
  patientPage.items.forEach(patient=>{
    const item = {type:'patient',id:patient.id,title:patient.name,detail:`Patient · ${patient.id}`};
    matches.push(item);globalSearchItems.set(`patient:${item.id}`,patient);
  });
  appointmentPage.items.forEach(appointment=>{
    const item = {type:'appointment',id:appointment.id,title:`${patientName(appointment.patientId)} · ${appointment.type}`,detail:`${formatDate(appointment.date)} at ${appointment.time} · ${dentistName(appointment.dentistId)}`};
    matches.push(item);globalSearchItems.set(`appointment:${item.id}`,appointment);
  });
  dentists.forEach((dentist) => {
    if (`${dentist.name} ${dentist.specialty}`.toLowerCase().includes(query.toLowerCase())) {
      const item = { type: 'dentist', id: dentist.id, title: dentist.name, detail: `Dentist · ${dentist.specialty}` };
      matches.push(item);globalSearchItems.set(`dentist:${item.id}`,dentist);
    }
  });
  recordPage.items.forEach(record=>{
    const item = {type:'record',id:record.id,title:`${patientName(record.patientId)} · ${record.procedure}`,detail:`Dental record · ${formatDate(record.date)}`};
    matches.push(item);globalSearchItems.set(`record:${item.id}`,record);
  });
  transactionPage.items.forEach(transaction=>{
    const item = {type:'transaction',id:transaction.id,title:`${patientName(transaction.patientId)} · ${transaction.description}`,detail:`${transaction.status} · ${formatMoney(transaction.amount)}`};
    matches.push(item);globalSearchItems.set(`transaction:${item.id}`,transaction);
  });

  results.innerHTML = matches.length
    ? matches.slice(0, 8).map((item) => `<button type="button" role="option" data-search-result data-type="${item.type}" data-id="${escapeHtml(item.id)}"><span class="search-result-title">${escapeHtml(item.title)}</span><span class="search-result-detail">${escapeHtml(item.detail)}</span></button>`).join('')
    : '<div class="search-no-results">No matching records found.</div>';
  results.classList.remove('hidden');
}

function renderNotifications() {
  const notifications = state.notifications || [];
  const unread = notifications.filter(notification => !notification.readAt);
  const count = unread.length;
  const badge = document.getElementById('notification-count');
  const panel = document.getElementById('notification-panel');
  badge.textContent = count > 9 ? '9+' : String(count);
  badge.classList.toggle('hidden', count === 0);

  const icons = { appointment:ICONS.appointments, clinic:ICONS.records, clinic_document:ICONS.records, follow_up:ICONS.clock, payment:ICONS.transactions };
  const items = notifications.slice(0,30).map(notification=>`<div class="notification-row ${notification.readAt?'read':''}"><button type="button" class="notification-item" data-notification-id="${escapeHtml(notification.id)}"><span class="notification-mark">${icons[notification.type]||ICONS.info}</span><span class="notification-copy"><strong>${escapeHtml(notification.title)}</strong><small>${escapeHtml(notification.message)}</small><time>${new Date(notification.createdAt).toLocaleString()}</time></span>${notification.readAt?'':'<i aria-label="Unread"></i>'}</button><div class="notification-actions"><button type="button" class="notification-action" data-notification-toggle-read="${escapeHtml(notification.id)}" aria-label="${notification.readAt?'Mark as unread':'Mark as read'}" title="${notification.readAt?'Mark as unread':'Mark as read'}">${notification.readAt?ICONS.info:ICONS.check}</button><button type="button" class="notification-action danger" data-notification-delete="${escapeHtml(notification.id)}" aria-label="Delete notification" title="Delete notification">${ICONS.trash}</button></div></div>`);
  panel.innerHTML = `<div class="notification-heading"><strong>Notifications</strong>${count?`<button type="button" data-notification-read-all>Mark all read</button>`:'<span>Up to date</span>'}</div>${items.length ? items.join('') : '<p class="notification-empty">You are all caught up.</p>'}`;
}

async function renderDentists() {
  const root = document.getElementById('view-content');
  const summary = await apiGet('/dashboard/summary');
  const appointmentsByDentist = new Map((summary.appointmentsByDentist || []).map(item=>[String(item.dentistId),item]));
  root.innerHTML = `
    <section class="directory-heading">
      <div><span class="section-eyebrow">CARE TEAM</span><h1>Our dentists</h1><p>Specialties and scheduled visits for your clinic team.</p></div>
      <div class="directory-count"><strong>${dentists.length}</strong><span>dentists</span></div>
    </section>
    ${dentists.length ? `<div class="dentist-grid">${dentists.map((dentist) => {
      const appointments = appointmentsByDentist.get(String(dentist.id)) || {count:0,today:0,nextDate:null};
      const initialsText = dentist.name.replace(/^Dr\\.?\\s*/i, '').split(/\\s+/).slice(0, 2).map((part) => part[0]).join('');
      return `<article class="dentist-card" data-dentist-id="${escapeHtml(dentist.id)}"><div class="dentist-card-top"><div class="dentist-avatar">${escapeHtml(initialsText)}</div><span class="dentist-status ${appointments.today ? 'busy' : 'available'}">${appointments.today ? 'On schedule today' : 'No visits today'}</span></div><h2>${escapeHtml(dentist.name)}</h2><p class="dentist-specialty">${escapeHtml(dentist.specialty)}</p><div class="dentist-card-meta"><span>${appointments.count} appointments on file</span><span>${appointments.nextDate ? `Next · ${formatDate(appointments.nextDate)}` : 'No upcoming visits'}</span></div><button type="button" class="btn btn-outline dentist-schedule" data-open-dentist-schedule="${escapeHtml(dentist.id)}">View appointments ${ICONS.appointments}</button></article>`;
    }).join('')}</div>` : emptyState('No dentists found', 'Dentists appear here after a dentist account has been registered.')}`;

  root.querySelectorAll('[data-open-dentist-schedule]').forEach((button) => button.addEventListener('click', () => {
    apptDentistFilter = button.dataset.openDentistSchedule;
    apptPage = 1;
    navigateTo('appointments');
    const row = document.querySelector(`[data-dentist-appointment="${CSS.escape(button.dataset.openDentistSchedule)}"]`);
    row?.scrollIntoView({ block: 'center', behavior: 'smooth' });
  }));
}

async function renderReports() {
  const root = document.getElementById('view-content');
  root.innerHTML = '<div class="panel"><div class="panel-body">Loading report…</div></div>';
  const summary = await apiGet(`/reports/summary?days=${reportDays}`);
  const statuses = Object.fromEntries(summary.statuses.map(item=>[item.status,item.count]));
  const appointments = Number(summary.appointments || 0);
  const completed = Number(statuses.Completed || 0);
  const collected = Number(summary.collected || 0);
  const outstanding = Number(summary.outstanding || 0);
  const serviceCounts = (summary.services || []).map(item=>[item.type,item.count]);
  const dentistCounts = (summary.dentists || []).map(item=>({
    dentist: dentists.find(value=>String(value.id)===String(item.dentist_id)) || {id:item.dentist_id,name:`Dentist ${item.dentist_id}`,specialty:''},
    count: item.count,
  }));
  const peakServiceCount = Math.max(1, ...serviceCounts.map((item) => item[1]));

  root.innerHTML = `
    <div class="report-heading"><div><span class="section-eyebrow">CLINIC PERFORMANCE</span><h1>Reports</h1><p>Appointments and payments recorded in the selected period.</p></div><label class="report-period">Period<select id="report-period"><option value="30" ${reportDays===30?'selected':''}>Last 30 days</option><option value="90" ${reportDays===90?'selected':''}>Last 90 days</option><option value="365" ${reportDays===365?'selected':''}>Last 12 months</option></select></label></div>
    <div class="stat-grid report-stats">
      <div class="stat-card"><div class="label">Appointments</div><div class="value">${appointments}</div><div class="hint">${completed} completed</div></div>
      <div class="stat-card"><div class="label">Collected revenue</div><div class="value">${formatMoney(collected)}</div><div class="hint">Payments marked paid</div></div>
      <div class="stat-card"><div class="label">Outstanding</div><div class="value">${formatMoney(outstanding)}</div><div class="hint">Pending and overdue</div></div>
      <div class="stat-card"><div class="label">Patients registered</div><div class="value">${summary.patients || 0}</div><div class="hint">Within this period</div></div>
    </div>
    <div class="report-grid">
      <section class="panel"><div class="panel-header"><div><h3>Appointment status</h3><p class="panel-subtitle">Distribution within the selected period</p></div></div><div class="panel-body report-status-list">${['Scheduled','Requested','Completed','Cancelled'].map((status) => { const value = Number(statuses[status] || 0); const percent = appointments ? Math.round(value / appointments * 100) : 0; return `<div class="report-status-row"><span>${status}</span><div class="report-track"><i class="status-${status.toLowerCase()}" style="width:${percent}%"></i></div><strong>${value}</strong></div>`; }).join('')}</div></section>
      <section class="panel"><div class="panel-header"><div><h3>Most scheduled services</h3><p class="panel-subtitle">By appointment type</p></div></div><div class="panel-body report-service-list">${serviceCounts.length ? serviceCounts.map(([name, count]) => `<div class="report-service-row"><div><span>${escapeHtml(name)}</span><strong>${count}</strong></div><div class="report-track"><i style="width:${Math.round(count / peakServiceCount * 100)}%"></i></div></div>`).join('') : '<p class="report-empty">No appointments in this period.</p>'}</div></section>
      <section class="panel report-dentists"><div class="panel-header"><div><h3>Dentist appointments</h3><p class="panel-subtitle">Assigned in the selected period</p></div></div><div class="panel-body"><div class="report-dentist-list">${dentistCounts.length ? dentistCounts.map(({ dentist, count }) => `<div class="report-dentist-row"><span class="dentist-avatar">${escapeHtml(dentist.name.replace(/^Dr\\.?\\s*/i, '').split(/\\s+/).slice(0, 2).map((part) => part[0]).join(''))}</span><div><strong>${escapeHtml(dentist.name)}</strong><small>${escapeHtml(dentist.specialty)}</small></div><b>${count}</b></div>`).join('') : '<p class="report-empty">No dentist data available.</p>'}</div></div></section>
    </div>`;
  document.getElementById('report-period').addEventListener('change', (event) => {
    reportDays = Number(event.target.value);
    renderReports();
  });
}
