const { forbidden } = require('./errors');

/** Returns the pod id a request may act on. Pod leads are always pinned to their own pod. */
function scopedPod(user, requestedPod) {
  if (user.role === 'pod_lead') {
    if (!user.pod) throw forbidden('This account is not linked to a pod.');
    if (requestedPod && String(requestedPod) !== String(user.pod)) {
      throw forbidden('Pod leads can only access their assigned pod.');
    }
    return String(user.pod);
  }
  return requestedPod ? String(requestedPod) : null;
}

function assertEmployeeAccess(user, employee) {
  if (!user) throw forbidden();
  if (user.role === 'manager') return;
  const podId = employee?.pod?._id || employee?.pod;
  if (!podId || String(podId) !== String(user.pod)) {
    throw forbidden('Pod leads can only access employees in their own pod.');
  }
}

function normalizeList(value) {
  if (value === undefined || value === null) return [];
  if (Array.isArray(value)) return value.map((item) => String(item).trim()).filter(Boolean);
  if (typeof value === 'string') {
    return value.split(',').map((item) => item.trim()).filter(Boolean);
  }
  return [];
}

module.exports = { scopedPod, assertEmployeeAccess, normalizeList };
