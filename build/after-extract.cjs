// Windows may briefly hold a freshly copied Electron executable while indexing it.
// Give the copy time to settle before electron-builder updates PE resources.
module.exports = async () => {
  await new Promise(resolve => setTimeout(resolve, 3000));
};
