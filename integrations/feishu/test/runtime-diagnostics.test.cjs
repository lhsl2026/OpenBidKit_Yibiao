const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const file=path.resolve(__dirname,'../runtime-diagnostics.cjs');
const safeFailureCode=fs.existsSync(file)?require(file).safeFailureCode:()=> 'startup_failed';
test('startup diagnostics distinguish resource, ownership and identity failures without exposing unknown text',()=>{
 assert.equal(safeFailureCode(Object.assign(Error('secret-token'),{code:'EADDRINUSE'})),'EADDRINUSE');
 assert.equal(safeFailureCode(Error('runner_instance_active')),'runner_instance_active');
 assert.equal(safeFailureCode(Error('process_identity_unavailable')),'process_identity_unavailable');
 assert.equal(safeFailureCode(Error('Bearer secret-token user@private.example')),'unclassified_runtime_failure');
 assert.equal(safeFailureCode({code:'private-secret',message:'not-an-approved-message'}),'unclassified_runtime_failure');
});
