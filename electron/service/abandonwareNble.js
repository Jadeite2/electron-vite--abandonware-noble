const { logger } = require('ee-core/log');
const noble = require('@abandonware/noble');
const { BrowserWindow } = require('electron');

/** 
 * BLE服务
 * @class
 */
class BLEService {
  constructor() {
    this.isScanning = false; // 扫描中
    this.connectedDevice = null; // 连接的设备
    this.devices = new Map(); // 发现的设备
    this.characteristics = new Map(); // 特征缓存
    
    // 绑定事件处理器
    this.setupEventListeners();
  }
  // @abandonware/noble中会把128位UUID格式化为不带横线的小写字符串
  formatUUID(uuid) {
    // 去除所有横线并转小写
    return uuid.replace(/-/g, '').toLowerCase();
  }
  // @abandonware/noble的characteristics返回的是4位16进制UUID
  normalizeUuid(uuid) {
    uuid = uuid.replace(/-/g, '').toLowerCase();
    // 如果是128位UUID，取第5到第8位
    if (uuid.length === 32) {
      return uuid.substr(4, 4);
    }
    // 如果本身就是4位，直接返回
    if (uuid.length === 4) {
      return uuid;
    }
    // 其它情况直接返回原始
    return uuid;
  }
   /**
     * 设置事件监听器
     */
  setupEventListeners() {
    noble.on('stateChange', async (state) => {
      // logger.info('BLE状态变化:', state);
      if (state === 'poweredOn') {
        // logger.info('蓝牙已启用，可以开始扫描');

      } else {
        // logger.warn('蓝牙不可用:', state);
        this.stopScan();
      }
    });

    noble.on('discover', (peripheral) => {
      console.log(`发现设备: ${peripheral.advertisement.localName}`);
      // 简化设备名称处理，只使用localName或默认名称
      const deviceName = peripheral.advertisement.localName || '--';
      const deviceInfo = {
        id: peripheral.id,
        name: deviceName,
        rssi: peripheral.rssi,
        connectable: peripheral.connectable,
        state: peripheral.state,
        advertisement: {
          localName: peripheral.advertisement.localName,
          txPowerLevel: peripheral.advertisement.txPowerLevel,
          manufacturerData: peripheral.advertisement.manufacturerData ? peripheral.advertisement.manufacturerData.toString('hex') : null,
          serviceData: peripheral.advertisement.serviceData,
          serviceUuids: peripheral.advertisement.serviceUuids || [],
          solicitationServiceUuids: peripheral.advertisement.solicitationServiceUuids || []
        },
        peripheral: peripheral // 保存完整的peripheral对象以便后续连接使用
      };
      this.devices.set(peripheral.id, deviceInfo);
    });
  }
  /**
   * 停止扫描设备
   */
  async stopScan() {
    try {
      if (!this.isScanning) {
        return { success: true, message: '未在扫描中' };
      }
      noble.stopScanning();
      this.isScanning = false;
      // logger.info('停止扫描BLE设备');
      return { success: true, message: '停止扫描设备' };
    } catch (error) {
      // logger.error('停止扫描失败:', error);
      return { success: false, message: error.message };
    }
  }
   /**
   * 断开设备连接
   */
   async disconnectDevice() {
    try {
      if (!this.connectedDevice) {
        return { success: true, message: '没有连接的蓝牙设备' };
      }
      return new Promise((resolve) => {
        this.connectedDevice.disconnect((error) => {
          if (error) {
            // logger.error('断开连接失败:', error);
          } else {
            // logger.info('设备断开连接成功');
          }  
          this.connectedDevice = null;
          this.characteristics.clear();
          resolve({
            success: true,
            message: '蓝牙设备已断开连接'
          });
        });
      });
    } catch (error) {
      // logger.error('断开设备异常:', error);
      return { success: false, message: error.message };
    }
  }
  /**
   * 获取蓝牙状态
   */
  async getBluetoothState() {
    return {
      state: noble.state,
      isScanning: this.isScanning,
      connectedDevice: this.connectedDevice ? {
        id: this.connectedDevice.id,
        name: this.connectedDevice.advertisement.localName || '--',
        state: this.connectedDevice.state,
        connectable: this.connectedDevice.connectable,
        rssi: this.connectedDevice.rssi,
        advertisement: {
          localName: this.connectedDevice.advertisement.localName,
          txPowerLevel: this.connectedDevice.advertisement.txPowerLevel,
          manufacturerData: this.connectedDevice.advertisement.manufacturerData ? this.connectedDevice.advertisement.manufacturerData.toString('hex') : null,
          serviceData: this.connectedDevice.advertisement.serviceData,
          serviceUuids: this.connectedDevice.advertisement.serviceUuids || [],
          solicitationServiceUuids: this.connectedDevice.advertisement.solicitationServiceUuids || []
        }
      } : null
    };
  }
  /**
   * 获取扫描到的设备列表
   */
  async getDevices() {
    const deviceList = Array.from(this.devices.values()).map(device => ({
      id: device.id,
      name: device.name,
      rssi: device.rssi,
      connectable: device.connectable,
      state: device.state,
      advertisement: {
        localName: device.advertisement.localName,
        txPowerLevel: device.advertisement.txPowerLevel,
        manufacturerData: device.advertisement.manufacturerData,
        serviceData: device.advertisement.serviceData,
        serviceUuids: device.advertisement.serviceUuids,
        solicitationServiceUuids: device.advertisement.solicitationServiceUuids
      }
    }));
    return {
      success: true,
      devices: deviceList,
      count: deviceList.length
    };
  }
   /**
   * 开始扫描设备
   */
  async startScan() {
    // let _serviceUuid = this.formatUUID(serviceUuid);
    try {
      if (noble.state !== 'poweredOn') {
        return { success: false, message: '蓝牙未启用'};
      }
      if (this.isScanning) {
        return { success: true, message: '已经在扫描中...' };
      }
      this.devices.clear();
      this.isScanning = true;
      // 扫描所有设备，或者指定特定服务UUID
      // Service 	UUID:0000e0ff-3c17-d293-8e48-14fe2e4da212
      await noble.startScanning([], true);

      // logger.info(noble, 'noblenoblenoblenoble')
      return { success: true, message: '开始扫描设备' };
    } catch (error) {
      this.isScanning = false;
      return { success: false, message: error.message };
    }
  }
/**
   * 连接设备
   */
  async connectDevice(deviceId, serviceUuid, writeUuid, notifyUuid) {
    let _serviceUuid = this.normalizeUuid(serviceUuid);
    let _writeUuid = this.formatUUID(writeUuid);
    let _notifyUuid = this.formatUUID(notifyUuid);
    logger.info('设备连接开始:', deviceId);
    const device = this.devices.get(deviceId);
    if (!device) {
      return { success: false, message: '设备未找到' };
    }
    const peripheral = device.peripheral;
    if (this.connectedDevice && this.connectedDevice.id !== peripheral.id) {
      await this.disconnectDevice();
    }
    const discoverAndCache = () => new Promise((resolve, reject) => {
      this.connectedDevice = peripheral;
      peripheral.discoverServices([_serviceUuid], (error, services) => {
        if (error) {
          reject(error);
          return;
        }
        const service = services.find(item => item.uuid === _serviceUuid);
        if (!service) {
          reject(new Error('未找到服务: ' + _serviceUuid));
          return;
        }
        service.discoverCharacteristics([], (error, characteristics) => {
          if (error) {
            reject(error);
            return;
          }
          const writeChar = characteristics.find(item => 
            this.normalizeUuid(item.uuid) === this.normalizeUuid(_writeUuid)
          );
          if (writeChar) {
            this.characteristics.set(_writeUuid, writeChar);
          }
          if (_notifyUuid) {
            const notifyChar = characteristics.find(item => 
              this.normalizeUuid(item.uuid) === this.normalizeUuid(_notifyUuid)
            );
            if (notifyChar) {
              this.characteristics.set(_notifyUuid, notifyChar);
            }
          }
          resolve({
            success: true,
            message: '设备连接成功',
            device: { id: device.id, name: device.name },
            services: services.length
          });
        });
      });
    });
    if (peripheral.state === 'connected') {
      try {
        return await discoverAndCache();
      } catch (error) {
        logger.error('连接设备异常:', error);
        return { success: false, message: error.message };
      }
    }
    const timeoutPromise = new Promise((_, reject) =>
      setTimeout(() => reject(new Error('连接超时')), 20000)
    );
    const connectPromise = new Promise((resolve, reject) => {
      peripheral.connect((error) => {
        if (error) {
          if (String(error && error.message || error).includes('already connected')) {
            discoverAndCache().then(resolve).catch(reject);
            return;
          }
          logger.error('连接设备失败:', error);
          reject(error);
          return;
        }
        discoverAndCache().then(resolve).catch(reject);
      });
    });
    try {
      return await Promise.race([connectPromise, timeoutPromise]);
    } catch (error) {
      logger.error('连接设备异常:', error);
      return { success: false, message: error.message };
    }
  }
   /**
   * 启动数据监听
   */
  async startDataListener(serviceUuid, notifyUuid) {
    let _serviceUuid = this.formatUUID(serviceUuid);
    let _notifyUuid = this.formatUUID(notifyUuid);
    if (!this.connectedDevice) {
      return { success: false, message: '没有连接的设备' };
    }
    try {
      // logger.info(this.characteristics, 'this.characteristics111111111111111')
      // 直接从缓存获取 notify 特征
      const characteristic = this.characteristics.get(_notifyUuid);
      if (!characteristic) {
        return { success: false, message: '未缓存notify特征，请先连接设备' };
      }
      // 设置监听
      return await this.setupCharacteristicDataListener(characteristic, _serviceUuid, _notifyUuid);
    } catch (error) {
      console.error('启动数据监听异常', error);
      return { success: false, message: error.message };
    }
  }

  /**
   * 设置特征数据监听
   */
  async setupCharacteristicDataListener(characteristic, _serviceUuid, _notifyUuid) {
    try {
      // 移除旧监听器，避免重复
      characteristic.removeAllListeners && characteristic.removeAllListeners('data');
      // 设置数据监听
      characteristic.on('data', (data) => {
        const hexData = data.toString('hex');
        logger.info('data====>>>>>>>', data);
        // 直接向渲染进程发送数据
        const mainWindow = BrowserWindow.getAllWindows()[0];
        if (mainWindow) {
          mainWindow.webContents.send('ble-data-received', {
            data: data,
            hexData: hexData,
            serviceUuid: _serviceUuid,
            characteristicUuid: _notifyUuid
          });
        }
      });
      await new Promise((resolve, reject) => {
        characteristic.subscribe((error) => {
          if (error) {
            reject(error);
          } else {
            resolve();
          }
        });
      });
      return {
        success: true,
        message: `notifyUuid数据监听已启动 (特征: ${_notifyUuid})`
      };
    } catch (error) {
      console.error('设置特征数据监听异常', error);
      return { success: false, message: error.message };
    }
  }
  /**
   * 停止数据监听
   */
  async stopDataListener(serviceUuid, characteristicUuid) {
    let _serviceUuid = this.formatUUID(serviceUuid);
    let _characteristicUuid = this.formatUUID(characteristicUuid);
    try {
      if (!this.connectedDevice) {
        return { success: true, message: '没有连接的设备' };
      }
      return new Promise((resolve, reject) => {
        this.connectedDevice.discoverServices([_serviceUuid], (error, services) => {
          if (error || !services.length) {
            resolve({ success: true, message: '服务未找到，视为已停止' });
            return;
          }
          logger.info(services, 'serviceserviceserviceservices', _serviceUuid)
          const service = services.find(item => this.normalizeUuid(item.uuid) === this.normalizeUuid(_serviceUuid));
          
          service.discoverCharacteristics([_characteristicUuid], (error, characteristics) => {
            if (error || !characteristics.length) {
              resolve({ success: true, message: '特征未找到，视为已停止' });
              return;
            }
            const characteristic = characteristics.find(item => this.normalizeUuid(item.uuid) === this.normalizeUuid(_characteristicUuid));
            if (!characteristic) {
              logger.info('未找到特征，无法取消订阅');
              resolve({
                success: true,
                message: '特征未找到，视为已停止'
              });
              return;
            }
            // 取消通知订阅
            characteristic.unsubscribe((error) => {
              if (error) {
                logger.info('停止蓝牙数据监听失败:', error);
              }
              // 移除所有数据监听器
              characteristic.removeAllListeners('data');
              logger.info('蓝牙数据监听已停止');
              resolve({
                success: true,
                message: '数据监听已停止'
              });
            });
          });
        });
      });
    } catch (error) {
      console.error('停止数据监听异常:', error);
      return { success: false, message: error.message };
    }
  }
  buildProtocolPacket(cmd, mudata) {
    const mudataLen = mudata == undefined ? 0 : mudata.length;
    // 根据自己的业务需求可能会有一些帧头帧尾+校验和的验证处理，需要自己根据业务实现
    let command = new Array(mudataLen + 7)
    command[0] = 0x95 //帧头
    command[1] = 0xAB //帧头
    command[2] = (1 + mudataLen + 2 + 1)//mudataLen是参数长度
    command[3] = cmd //命令码
    return command
  }

  /**
   * 发送0xB0命令
   * @param {Array<number>|string} cmd - 命令或数据
   * @param {string} writeUuid - 特征UUID
   */
    async sendB1Command(cmd, serviceUuid, writeUuid) {
    let _serviceUuid = this.formatUUID(serviceUuid);
    let _writeUuid = this.formatUUID(writeUuid);
    try {
      // 开始发送0xB0命令
      if (!this.connectedDevice) {
        const error = '没有连接的设备';
        console.error('send error:', error);
        return { success: false, message: error };
      }
      const characteristic = this.characteristics.get(_writeUuid);
      // logger.info(this.characteristics, 'characteristiccharacteristiccharacteristiccharacteristic')
      if (!characteristic) {
        return { success: false, message: '未缓存特征，请先连接设备' };
      }
      // 构建0xB0命令数据包
      let packet = null;
      let dataBuffer = null;
      let hexData = null;
      // 手动按钮发送
      if (typeof(cmd) == 'number') { 
        packet = this.buildProtocolPacket(cmd);
        dataBuffer = Buffer.from(packet)
        hexData = dataBuffer.toString('hex');
      }
      await new Promise((resolve, reject) => {
        characteristic.write(dataBuffer, false, (error) => {
          if (error) {
            reject(new Error(`写入数据失败: ${error.message}`));
          } else {
            resolve();
          }
        });
      });
      return {
        success: true,
        message: `${cmd}发送成功`,
        dataBuffer: dataBuffer,
        sentData: hexData.toUpperCase(),
        usedCharacteristic: characteristic.uuid
      };
    } catch (error) {
      console.error('发送0xB0命令异常:', error);
      return { success: false, message: `发送命令异常: ${error.message}` };
    }
  }
}

BLEService.toString = () => '[class BLEService]';

module.exports = {
  BLEService,
  bleService: new BLEService()
}; 
