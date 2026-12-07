'use strict';
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const directory = process.env.CID_ACCOUNT_DIR || path.join(__dirname, '..', '..', '.cid-private');
const filename = path.join(directory, 'account.json');
function hashPassword(password, salt = crypto.randomBytes(24).toString('hex')) {
  return {salt, hash:crypto.scryptSync(password,salt,64,{N:32768,r:8,p:1,maxmem:64*1024*1024}).toString('hex')};
}
function equal(a,b) {if(typeof a!=='string'||typeof b!=='string')return false;const x=Buffer.from(a),y=Buffer.from(b);return x.length===y.length&&crypto.timingSafeEqual(x,y);}
function save(account) {
  fs.mkdirSync(directory,{recursive:true,mode:0o700});
  const tmp=filename+'.'+crypto.randomBytes(8).toString('hex')+'.tmp';
  try {fs.writeFileSync(tmp,JSON.stringify(account)+'\n',{mode:0o600,flag:'wx'});fs.renameSync(tmp,filename);}
  finally {try{fs.unlinkSync(tmp)}catch(e){if(e.code!=='ENOENT')throw e;}}
}
function getAccount() {
  try {
    const account=JSON.parse(fs.readFileSync(filename,'utf8'));
    if(typeof account.usuario!=='string'||!account.usuario||!/^[a-f0-9]{48}$/.test(account.salt)||!/^[a-f0-9]{128}$/.test(account.hash)||!/^[a-f0-9]{48}$/.test(account.version))throw Error('Archivo de credenciales inválido');
    return account;
  } catch(e) {
    if(e.code!=='ENOENT')throw e;
    const usuario=process.env.ADMIN_USER, password=process.env.ADMIN_PASS;
    if(!usuario||!password)throw Error('Faltan las credenciales iniciales de administración');
    const account={usuario,...hashPassword(password),version:crypto.randomBytes(24).toString('hex')};
    save(account);return account;
  }
}
function verifyPassword(account,password){return typeof password==='string'&&password.length<=1024&&equal(hashPassword(password,account.salt).hash,account.hash);}
function updateAccount(account,usuario,password){
  const updated={usuario,...(password?hashPassword(password):{salt:account.salt,hash:account.hash}),version:crypto.randomBytes(24).toString('hex')};
  save(updated);return updated;
}
module.exports={getAccount,verifyPassword,updateAccount,equal};
