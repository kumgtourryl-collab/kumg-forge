// KUMG Forge: owner pages ask for the two-step code when it is switched on.
// (The database enforces this too: with two-step on, a password alone cannot use admin powers.)
(async function(){
  try {
    const s = await db.auth.getSession();
    if (!s.data.session) return;
    const r = await db.auth.mfa.getAuthenticatorAssuranceLevel();
    if (r.data && r.data.nextLevel === 'aal2' && r.data.currentLevel !== 'aal2'){
      const page = location.pathname.split('/').pop() || 'admin.html';
      location.href = 'security.html?verify=1&next=' + encodeURIComponent(page);
    }
  } catch(e){}
})();
