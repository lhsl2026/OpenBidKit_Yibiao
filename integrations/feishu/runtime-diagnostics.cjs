'use strict';
const approved=new Set(['EADDRINUSE','EADDRNOTAVAIL','EACCES','ENOMEM','EPERM','runner_instance_active','runner_lease_lost','snapshot_unavailable','process_identity_unavailable','supervisor_identity_missing','orphan_identity_uncertain','supervisor_already_running','process_identity_mismatch','child_stop_failed','child_stop_timeout']);
function safeFailureCode(error){
 for(const value of [error?.code,error?.message])if(approved.has(value))return value;
 return 'unclassified_runtime_failure';
}
module.exports={safeFailureCode};
