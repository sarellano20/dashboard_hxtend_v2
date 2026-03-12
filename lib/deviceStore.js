let devices = [];
let lastId = 1;

export function getDevices() {
  return devices;
}

export function addDevice() {
  const newDevice = {
    id: lastId++,
    name: "Connected Device",
    devicetype: "phone",
    status: 1,
    createdAt: Date.now(),
    updatedAt: Date.now(),
  };

  devices.push(newDevice);
  return newDevice;
}

export function disconnectDevice(id) {
  const index = devices.findIndex((d) => String(d.id) === String(id));
  if (index === -1) return null;

  devices[index] = {
    ...devices[index],
    status: 0,
    updatedAt: Date.now(),
  };

  return devices[index];
}

export function removeDisconnectedDevices() {
  devices = devices.filter((d) => Number(d.status) === 1);
  return devices;
}