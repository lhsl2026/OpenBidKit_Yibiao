const {test}=require('node:test');
const assert=require('node:assert/strict');
const {execFileSync}=require('node:child_process');
const path=require('node:path');
const fs=require('node:fs');const os=require('node:os');
const {execFile}=require('node:child_process');
const shell='C:/Users/Admin/.cache/codex-runtimes/codex-primary-runtime/dependencies/native/powershell/pwsh.exe';
const processScript=path.resolve(__dirname,'../deployment/Process-Feishu.ps1').replace(/'/g,"''");
function run(codes,{noticeFails=false,stopAfterPause=false}={}){
 const code=`. '${processScript}'
$state=@{calls=0;notices=0;pauses=0};$codes=@(${codes.join(',')})
$run={ $i=$state.calls;$state.calls++;return $codes[$i] }
$notice={ $state.notices++;${noticeFails?"throw 'network_unavailable'":''} }
$pause={ $state.pauses++ }
if(Get-Command Invoke-FeishuSupervisorLoop -ErrorAction SilentlyContinue){$exitCode=Invoke-FeishuSupervisorLoop -Run $run -NotifyFailure $notice -Pause $pause -StopRequested { ${stopAfterPause?'$state.pauses -ge 1':'$false'} }}else{$exitCode=& $run}
@{exitCode=$exitCode;calls=$state.calls;notices=$state.notices;pauses=$state.pauses}|ConvertTo-Json -Compress`;
 return JSON.parse(execFileSync(shell,['-NoProfile','-NonInteractive','-Command',code],{encoding:'utf8',windowsHide:true}).trim());
}
test('startup layer survives repeated supervisor exits and never restarts an intentional clean stop',()=>{
 assert.deepEqual(run([1,1,1,1,0]),{exitCode:0,calls:5,notices:4,pauses:4});
 assert.deepEqual(run([0]),{exitCode:0,calls:1,notices:0,pauses:0});
});
test('an unavailable notification service cannot stop startup recovery',()=>{
 assert.deepEqual(run([1,0],{noticeFails:true}),{exitCode:0,calls:2,notices:1,pauses:1});
});
test('a stop requested during retry wait prevents the next supervisor launch',()=>{
 assert.deepEqual(run([1,0],{stopAfterPause:true}),{exitCode:0,calls:1,notices:1,pauses:1});
});
test('separate launchers for the same installation cannot overlap or resurrect a stopped retry', {timeout:15000},async t=>{
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'bid-launcher-')),quote=s=>s.replace(/'/g,"''");
 const started=path.join(root,'started'),duplicate=path.join(root,'duplicate');
 const command=`. '${processScript}'; Invoke-FeishuSupervisorLoop -DataRoot '${quote(root)}' -Run { [IO.File]::WriteAllText('${quote(started)}','started'); 1 } -NotifyFailure {} -Pause { Start-Sleep -Milliseconds 50 }`;
 const first=execFile(shell,['-NoProfile','-NonInteractive','-Command',command],{windowsHide:true});
 const finished=new Promise(resolve=>first.once('exit',(code)=>resolve(code)));
 t.after(async()=>{if(first.exitCode===null)first.kill();await finished;fs.rmSync(root,{recursive:true,force:true});});
 const deadline=Date.now()+5000;while(!fs.existsSync(started)&&Date.now()<deadline)await new Promise(r=>setTimeout(r,50));assert.ok(fs.existsSync(started));
 const second=`. '${processScript}'; Invoke-FeishuSupervisorLoop -DataRoot '${quote(root)}' -Run { [IO.File]::WriteAllText('${quote(duplicate)}','duplicate'); 0 } -NotifyFailure { throw 'must stay quiet' }`;
 execFileSync(shell,['-NoProfile','-NonInteractive','-Command',second],{windowsHide:true});assert.equal(fs.existsSync(duplicate),false);
 fs.writeFileSync(path.join(root,'startup.stop'),'stop');assert.equal(await finished,0);
});
