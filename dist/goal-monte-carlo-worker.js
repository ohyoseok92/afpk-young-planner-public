"use strict";
importScripts("./team-simulations-core.js");
self.onmessage=(event)=>{
  try {self.postMessage({id:event.data.id,result:self.teamSimCore.monteCarlo(event.data.input)});}
  catch(error){self.postMessage({id:event.data.id,error:String(error.message||error)});}
};
