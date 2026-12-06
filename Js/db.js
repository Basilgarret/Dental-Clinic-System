/* ======================================================================
   DATABASE LOADING
   The real database is PostgreSQL, reached through the API server
   (see server.js). This file's job is
   just to pull the current data into the browser's in-memory `dentists`
   / `state` arrays so the existing render functions can use them
   exactly as before. Individual add/edit/delete actions save themselves
   straight to the API at the moment they happen (see each module's
   openXForm / delete handlers) — there is no separate "save everything"
   step anymore.
====================================================================== */

async function loadDB(user){
  const [dentistList, patientList, serviceList, clinicList, notificationList, dashboardSummary] = await Promise.all([
    apiGet('/dentists'),
    apiGet('/patients'),
    apiGet('/services'),
    apiGet('/clinics'),
    apiGet('/notifications'),
    apiGet('/dashboard/summary'),
  ]);

  dentists.length = 0;
  dentistList.forEach(d => dentists.push(d));

  state.patients = patientList;
  state.appointments = [];
  state.dentalRecords = [];
  state.prescriptions = [];
  state.transactions = [];
  state.services = serviceList;
  state.clinics = clinicList;
  state.followUps = [];
  state.notifications = notificationList;
  state.dashboardSummary = dashboardSummary;
}

// Used on the login/signup screen, before anyone is signed in: just the
// dentist list, needed for the "Preferred Dentist" field on the Patient
// sign-up form. The full loadDB() above runs again right after login.
async function loadDentists(){
  const list = await apiGet('/dentists');
  dentists.length = 0;
  list.forEach(d => dentists.push(d));
}

async function checkHasAccounts(){
  const result = await apiGet('/auth/status');
  return !!(result && result.hasAccounts);
}
