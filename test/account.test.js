'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const os=require('node:os');
const path=require('node:path');
test('credenciales persistentes, verificación y rotación',()=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'cid-account-'));
  const prev={CID_ACCOUNT_DIR:process.env.CID_ACCOUNT_DIR,ADMIN_USER:process.env.ADMIN_USER,ADMIN_PASS:process.env.ADMIN_PASS};
  const modulePath=require.resolve('../src/security/account');
  try{
    Object.assign(process.env,{CID_ACCOUNT_DIR:dir,ADMIN_USER:'admin',ADMIN_PASS:'initial-test-password'});
    delete require.cache[modulePath];
    const auth=require(modulePath);
    const initial=auth.getAccount();
    assert.equal(initial.usuario,'admin');
    assert.equal(auth.verifyPassword(initial,'initial-test-password'),true);
    assert.equal(auth.verifyPassword(initial,'wrong-password'),false);
    const next=auth.updateAccount(initial,'nuevo','new-test-password-2026');
    assert.notEqual(next.version,initial.version);
    assert.notEqual(next.hash,initial.hash);
    delete require.cache[modulePath];
    const reopened=require(modulePath);
    const saved=reopened.getAccount();
    assert.equal(saved.usuario,'nuevo');
    assert.equal(reopened.verifyPassword(saved,'new-test-password-2026'),true);
    assert.equal(reopened.verifyPassword(saved,'initial-test-password'),false);
    const raw=fs.readFileSync(path.join(dir,'account.json'),'utf8');
    assert.ok(!raw.includes('new-test-password-2026'));
    assert.equal(fs.statSync(path.join(dir,'account.json')).mode&0o777,0o600);
    const userOnly=reopened.updateAccount(saved,'otro','');
    assert.equal(reopened.verifyPassword(userOnly,'new-test-password-2026'),true);
    assert.notEqual(userOnly.version,saved.version);
  }finally{delete require.cache[modulePath];for(const [k,v] of Object.entries(prev)){if(v===undefined)delete process.env[k];else process.env[k]=v;}fs.rmSync(dir,{recursive:true,force:true});}
});
