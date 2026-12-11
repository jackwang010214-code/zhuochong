import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';

const source = readFileSync('src/main.js', 'utf8');
const code = source.slice(source.indexOf("handle('save-settings'"), source.indexOf("handle('set-pet-scale'"));
const values = {mode:'api',apiFormat:'custom',endpoint:'https://example.test/api',model:'model',apiKey:'key',voiceEnabled:false,volume:.5,petScale:1.5,skin:'keyword',roaming:false,chatter:false};
function setup({encryption=true, disk=true} = {}) {
  const original={mode:'local',skin:'golden',voiceEnabled:true,roaming:true,endpoint:'',apiKeyEncrypted:''};
  const c=vm.createContext({config:{...original},
    handle:(_name,fn)=>{c.save=fn;}, endpointURL(){},normalizeVolume:Number,normalizeScale:Number,
    safeStorage:{isEncryptionAvailable:()=>encryption,encryptString:()=>Buffer.from('encrypted')},
    persist:next=>{if(!disk)throw Error('磁盘写入失败');c.config=next;},
    stopVoice(){},resizePet(){},isPetExpanded:()=>false,cancelRoaming(){},scheduleRoam(){},emit(){},publicConfig:()=>c.config});
  vm.runInContext(code,c);return {c,original};
}
test('API 密钥加密失败时保留原配置',()=>{
  const {c,original}=setup({encryption:false});assert.throws(()=>c.save(values),/加密/);assert.deepEqual(c.config,original);
});
test('配置写入失败时不部分应用新配置',()=>{
  const {c,original}=setup({disk:false});assert.throws(()=>c.save(values),/写入/);assert.deepEqual(c.config,original);
});
test('成功写入后才应用新配置',()=>{
  const {c}=setup();const saved=c.save(values);assert.equal(saved.skin,'keyword');assert.equal(saved.mode,'api');assert.equal(saved.apiKeyEncrypted,Buffer.from('encrypted').toString('base64'));
});
