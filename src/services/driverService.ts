
import * as vscode from 'vscode';
import * as cp from 'child_process';
import * as path from 'path';
import * as https from 'https';
import { Driver, DriverCategory } from '../types';

// GitHub API URL for tinygo-drivers repo
const DRIVERS_REPO_API = 'https://api.github.com/repos/tinygo-org/drivers/contents?ref=release';

// Directories to exclude (not actual drivers)
const EXCLUDED_DIRS = new Set([
    '.github', 'examples', 'image', 'net', 'internal', 'cmd',
    'testdata', 'tools', 'pixel', 'displays', 'fonts'
]);

// Driver metadata for categorization and descriptions
const DRIVER_METADATA: Record<string, { description: string; category: DriverCategory; interfaces: string[]; tags: string[] }> = {
    // Sensors
    'adxl345': { description: '3-axis accelerometer', category: 'sensors', interfaces: ['I2C', 'SPI'], tags: ['accelerometer', 'motion'] },
    'bh1750': { description: 'Ambient light sensor', category: 'sensors', interfaces: ['I2C'], tags: ['light', 'lux'] },
    'bme280': { description: 'Temperature, humidity, pressure sensor', category: 'sensors', interfaces: ['I2C', 'SPI'], tags: ['temperature', 'humidity', 'pressure'] },
    'bmi160': { description: '6-axis IMU', category: 'sensors', interfaces: ['I2C', 'SPI'], tags: ['imu', 'accelerometer', 'gyroscope'] },
    'bmp180': { description: 'Barometric pressure sensor', category: 'sensors', interfaces: ['I2C'], tags: ['pressure', 'altitude'] },
    'bmp280': { description: 'Barometric pressure sensor', category: 'sensors', interfaces: ['I2C', 'SPI'], tags: ['pressure', 'temperature'] },
    'dht': { description: 'DHT11/DHT22 temperature & humidity sensor', category: 'sensors', interfaces: ['GPIO'], tags: ['temperature', 'humidity'] },
    'ds1307': { description: 'Real-time clock', category: 'sensors', interfaces: ['I2C'], tags: ['rtc', 'time'] },
    'ds18b20': { description: 'Digital temperature sensor', category: 'sensors', interfaces: ['1-Wire'], tags: ['temperature'] },
    'ds3231': { description: 'Precision real-time clock', category: 'sensors', interfaces: ['I2C'], tags: ['rtc', 'time'] },
    'hdc1080': { description: 'Temperature & humidity sensor', category: 'sensors', interfaces: ['I2C'], tags: ['temperature', 'humidity'] },
    'hts221': { description: 'Humidity and temperature sensor', category: 'sensors', interfaces: ['I2C'], tags: ['temperature', 'humidity'] },
    'lis2mdl': { description: '3-axis magnetometer', category: 'sensors', interfaces: ['I2C', 'SPI'], tags: ['magnetometer', 'compass'] },
    'lis3dh': { description: '3-axis accelerometer', category: 'sensors', interfaces: ['I2C', 'SPI'], tags: ['accelerometer', 'motion'] },
    'lps22hb': { description: 'Pressure sensor', category: 'sensors', interfaces: ['I2C', 'SPI'], tags: ['pressure', 'altitude'] },
    'lsm6ds3': { description: '6-axis IMU', category: 'sensors', interfaces: ['I2C', 'SPI'], tags: ['imu', 'accelerometer', 'gyroscope'] },
    'lsm9ds1': { description: '9-axis IMU', category: 'sensors', interfaces: ['I2C', 'SPI'], tags: ['imu', 'accelerometer', 'gyroscope', 'magnetometer'] },
    'mma8653': { description: '3-axis accelerometer', category: 'sensors', interfaces: ['I2C'], tags: ['accelerometer', 'motion'] },
    'mpu6050': { description: '6-axis IMU', category: 'sensors', interfaces: ['I2C'], tags: ['imu', 'accelerometer', 'gyroscope'] },
    'sht3x': { description: 'Temperature & humidity sensor', category: 'sensors', interfaces: ['I2C'], tags: ['temperature', 'humidity'] },
    'tsl2561': { description: 'Light-to-digital converter', category: 'sensors', interfaces: ['I2C'], tags: ['light', 'lux'] },
    'veml6070': { description: 'UV light sensor', category: 'sensors', interfaces: ['I2C'], tags: ['uv', 'light'] },
    'vl53l1x': { description: 'Time-of-flight distance sensor', category: 'sensors', interfaces: ['I2C'], tags: ['distance', 'lidar', 'tof'] },
    'aht20': { description: 'Temperature & humidity sensor', category: 'sensors', interfaces: ['I2C'], tags: ['temperature', 'humidity'] },
    'amg88xx': { description: 'IR thermal camera', category: 'sensors', interfaces: ['I2C'], tags: ['thermal', 'infrared', 'camera'] },
    'apds9960': { description: 'Gesture, proximity, color sensor', category: 'sensors', interfaces: ['I2C'], tags: ['gesture', 'proximity', 'color'] },
    'bmp388': { description: 'Pressure sensor', category: 'sensors', interfaces: ['I2C', 'SPI'], tags: ['pressure', 'altitude'] },
    'ina260': { description: 'Current/voltage/power monitor', category: 'sensors', interfaces: ['I2C'], tags: ['current', 'voltage', 'power'] },
    'max6675': { description: 'Thermocouple interface', category: 'sensors', interfaces: ['SPI'], tags: ['temperature', 'thermocouple'] },
    'mcp9808': { description: 'High-accuracy temperature sensor', category: 'sensors', interfaces: ['I2C'], tags: ['temperature'] },
    'mlx90614': { description: 'IR temperature sensor', category: 'sensors', interfaces: ['I2C'], tags: ['temperature', 'infrared'] },
    'pcf8523': { description: 'Real-time clock', category: 'sensors', interfaces: ['I2C'], tags: ['rtc', 'time'] },
    'scd4x': { description: 'CO2, temperature, humidity sensor', category: 'sensors', interfaces: ['I2C'], tags: ['co2', 'temperature', 'humidity'] },
    'tmp102': { description: 'Temperature sensor', category: 'sensors', interfaces: ['I2C'], tags: ['temperature'] },

    // Displays
    'gc9a01': { description: 'Round LCD display driver', category: 'displays', interfaces: ['SPI'], tags: ['lcd', 'round', 'color'] },
    'hd44780': { description: 'Character LCD display', category: 'displays', interfaces: ['GPIO', 'I2C'], tags: ['lcd', 'character'] },
    'hub75': { description: 'RGB LED matrix panels', category: 'displays', interfaces: ['GPIO'], tags: ['led', 'matrix', 'rgb'] },
    'ili9341': { description: 'TFT LCD display driver', category: 'displays', interfaces: ['SPI'], tags: ['lcd', 'tft', 'color'] },
    'max7219': { description: '7-segment/LED matrix driver', category: 'displays', interfaces: ['SPI'], tags: ['led', '7-segment', 'matrix'] },
    'pcd8544': { description: 'Nokia 5110 LCD', category: 'displays', interfaces: ['SPI'], tags: ['lcd', 'monochrome'] },
    'sh1106': { description: 'OLED display driver', category: 'displays', interfaces: ['I2C', 'SPI'], tags: ['oled', 'monochrome'] },
    'ssd1306': { description: 'OLED display driver', category: 'displays', interfaces: ['I2C', 'SPI'], tags: ['oled', 'monochrome'] },
    'ssd1331': { description: 'Color OLED display', category: 'displays', interfaces: ['SPI'], tags: ['oled', 'color'] },
    'ssd1351': { description: 'Color OLED display', category: 'displays', interfaces: ['SPI'], tags: ['oled', 'color'] },
    'st7735': { description: 'TFT LCD display driver', category: 'displays', interfaces: ['SPI'], tags: ['lcd', 'tft', 'color'] },
    'st7789': { description: 'TFT LCD display driver', category: 'displays', interfaces: ['SPI'], tags: ['lcd', 'tft', 'color'] },
    'tm1637': { description: '7-segment LED display', category: 'displays', interfaces: ['GPIO'], tags: ['led', '7-segment'] },
    'waveshare-epd': { description: 'E-Paper display', category: 'displays', interfaces: ['SPI'], tags: ['e-paper', 'e-ink'] },
    'uc8151': { description: 'E-Paper display driver', category: 'displays', interfaces: ['SPI'], tags: ['e-paper', 'e-ink'] },

    // Motors
    'l293x': { description: 'DC motor driver', category: 'motors', interfaces: ['GPIO', 'PWM'], tags: ['motor', 'dc', 'h-bridge'] },
    'l9110x': { description: 'DC motor driver', category: 'motors', interfaces: ['GPIO', 'PWM'], tags: ['motor', 'dc'] },
    'pca9685': { description: '16-channel PWM/Servo driver', category: 'motors', interfaces: ['I2C'], tags: ['pwm', 'servo', 'led'] },
    'servo': { description: 'Servo motor control', category: 'motors', interfaces: ['PWM'], tags: ['servo', 'motor'] },
    'tmc2209': { description: 'Trinamic stepper motor driver with UART', category: 'motors', interfaces: ['UART'], tags: ['stepper', 'motor', 'trinamic', 'silent'] },
    'tmc5160': { description: 'Trinamic high-power stepper driver with SPI', category: 'motors', interfaces: ['SPI'], tags: ['stepper', 'motor', 'trinamic', 'high-power'] },
    'drv8833': { description: 'Dual H-bridge motor driver', category: 'motors', interfaces: ['GPIO', 'PWM'], tags: ['motor', 'dc', 'h-bridge'] },
    'easystepper': { description: 'Stepper motor driver', category: 'motors', interfaces: ['GPIO'], tags: ['stepper', 'motor'] },

    // Communication
    'espat': { description: 'ESP8266/ESP32 WiFi module (AT commands)', category: 'communication', interfaces: ['UART'], tags: ['wifi', 'esp8266', 'esp32'] },
    'hc06': { description: 'Bluetooth serial module', category: 'communication', interfaces: ['UART'], tags: ['bluetooth', 'serial'] },
    'lora': { description: 'LoRa radio module', category: 'communication', interfaces: ['SPI'], tags: ['lora', 'radio', 'wireless'] },
    'rtl8720dn': { description: 'WiFi/BLE module', category: 'communication', interfaces: ['SPI'], tags: ['wifi', 'bluetooth'] },
    'sx126x': { description: 'LoRa transceiver', category: 'communication', interfaces: ['SPI'], tags: ['lora', 'radio'] },
    'sx127x': { description: 'LoRa transceiver', category: 'communication', interfaces: ['SPI'], tags: ['lora', 'radio'] },
    'wifinina': { description: 'WiFi NINA module', category: 'communication', interfaces: ['SPI'], tags: ['wifi'] },
    'xpt2046': { description: 'Touch controller', category: 'input', interfaces: ['SPI'], tags: ['touch', 'resistive'] },
    'can': { description: 'CAN bus interface', category: 'communication', interfaces: ['CAN'], tags: ['can', 'canbus', 'automotive'] },
    'mcp2515': { description: 'CAN controller with SPI', category: 'communication', interfaces: ['SPI'], tags: ['can', 'canbus'] },
    'nrf24': { description: '2.4GHz wireless transceiver', category: 'communication', interfaces: ['SPI'], tags: ['wireless', 'radio', '2.4ghz'] },

    // Storage
    'at24cx': { description: 'I2C EEPROM', category: 'storage', interfaces: ['I2C'], tags: ['eeprom', 'memory'] },
    'flash': { description: 'SPI flash memory', category: 'storage', interfaces: ['SPI'], tags: ['flash', 'memory'] },
    'sdcard': { description: 'SD/MMC card reader', category: 'storage', interfaces: ['SPI'], tags: ['sdcard', 'storage', 'filesystem'] },

    // Audio
    'buzzer': { description: 'Piezo buzzer', category: 'audio', interfaces: ['PWM'], tags: ['buzzer', 'sound', 'piezo'] },
    'i2s': { description: 'I2S audio interface', category: 'audio', interfaces: ['I2S'], tags: ['audio', 'digital', 'dac'] },
    'tone': { description: 'Tone generator', category: 'audio', interfaces: ['PWM'], tags: ['tone', 'sound', 'music'] },

    // Input
    'keypad4x4': { description: '4x4 matrix keypad', category: 'input', interfaces: ['GPIO'], tags: ['keypad', 'matrix', 'buttons'] },
    'rotary': { description: 'Rotary encoder', category: 'input', interfaces: ['GPIO'], tags: ['encoder', 'rotary', 'dial'] },
    'touch': { description: 'Capacitive touch interface', category: 'input', interfaces: ['ADC'], tags: ['touch', 'capacitive'] },
    'ft6336': { description: 'Capacitive touch controller', category: 'input', interfaces: ['I2C'], tags: ['touch', 'capacitive'] },

    // LEDs
    'apa102': { description: 'APA102/DotStar addressable LEDs', category: 'leds', interfaces: ['SPI'], tags: ['dotstar', 'addressable', 'rgb'] },
    'is31fl3731': { description: 'LED matrix driver', category: 'leds', interfaces: ['I2C'], tags: ['led', 'matrix'] },
    'ws2812': { description: 'NeoPixel/WS2812 addressable LEDs', category: 'leds', interfaces: ['GPIO'], tags: ['neopixel', 'addressable', 'rgb'] },
    'apa104': { description: 'APA104 addressable LEDs', category: 'leds', interfaces: ['GPIO'], tags: ['addressable', 'rgb'] },
    'p9813': { description: 'P9813 LED driver', category: 'leds', interfaces: ['GPIO'], tags: ['led', 'rgb'] },
    'sk9822': { description: 'SK9822 addressable LEDs', category: 'leds', interfaces: ['SPI'], tags: ['addressable', 'rgb'] },
};

// Fallback static list of known drivers
const KNOWN_DRIVERS: Driver[] = [
    // Sensors
    { name: 'ADXL345', package: 'tinygo.org/x/drivers/adxl345', description: '3-axis accelerometer', category: 'sensors', interfaces: ['I2C', 'SPI'], tags: ['accelerometer', 'motion'], documentationUrl: 'https://pkg.go.dev/tinygo.org/x/drivers/adxl345' },
    { name: 'BH1750', package: 'tinygo.org/x/drivers/bh1750', description: 'Ambient light sensor', category: 'sensors', interfaces: ['I2C'], tags: ['light', 'lux'], documentationUrl: 'https://pkg.go.dev/tinygo.org/x/drivers/bh1750' },
    { name: 'BME280', package: 'tinygo.org/x/drivers/bme280', description: 'Temperature, humidity, pressure sensor', category: 'sensors', interfaces: ['I2C', 'SPI'], tags: ['temperature', 'humidity', 'pressure', 'weather'], documentationUrl: 'https://pkg.go.dev/tinygo.org/x/drivers/bme280' },
    { name: 'BMI160', package: 'tinygo.org/x/drivers/bmi160', description: '6-axis IMU (accelerometer + gyroscope)', category: 'sensors', interfaces: ['I2C', 'SPI'], tags: ['imu', 'accelerometer', 'gyroscope'], documentationUrl: 'https://pkg.go.dev/tinygo.org/x/drivers/bmi160' },
    { name: 'BMP180', package: 'tinygo.org/x/drivers/bmp180', description: 'Barometric pressure sensor', category: 'sensors', interfaces: ['I2C'], tags: ['pressure', 'altitude'], documentationUrl: 'https://pkg.go.dev/tinygo.org/x/drivers/bmp180' },
    { name: 'BMP280', package: 'tinygo.org/x/drivers/bmp280', description: 'Barometric pressure sensor', category: 'sensors', interfaces: ['I2C', 'SPI'], tags: ['pressure', 'temperature'], documentationUrl: 'https://pkg.go.dev/tinygo.org/x/drivers/bmp280' },
    { name: 'DHT', package: 'tinygo.org/x/drivers/dht', description: 'DHT11/DHT22 temperature & humidity sensor', category: 'sensors', interfaces: ['GPIO'], tags: ['temperature', 'humidity'], documentationUrl: 'https://pkg.go.dev/tinygo.org/x/drivers/dht' },
    { name: 'DS1307', package: 'tinygo.org/x/drivers/ds1307', description: 'Real-time clock', category: 'sensors', interfaces: ['I2C'], tags: ['rtc', 'time', 'clock'], documentationUrl: 'https://pkg.go.dev/tinygo.org/x/drivers/ds1307' },
    { name: 'DS18B20', package: 'tinygo.org/x/drivers/ds18b20', description: 'Digital temperature sensor', category: 'sensors', interfaces: ['1-Wire'], tags: ['temperature'], documentationUrl: 'https://pkg.go.dev/tinygo.org/x/drivers/ds18b20' },
    { name: 'DS3231', package: 'tinygo.org/x/drivers/ds3231', description: 'Precision real-time clock', category: 'sensors', interfaces: ['I2C'], tags: ['rtc', 'time', 'clock'], documentationUrl: 'https://pkg.go.dev/tinygo.org/x/drivers/ds3231' },
    { name: 'HDC1080', package: 'tinygo.org/x/drivers/hdc1080', description: 'Temperature & humidity sensor', category: 'sensors', interfaces: ['I2C'], tags: ['temperature', 'humidity'], documentationUrl: 'https://pkg.go.dev/tinygo.org/x/drivers/hdc1080' },
    { name: 'HTS221', package: 'tinygo.org/x/drivers/hts221', description: 'Humidity and temperature sensor', category: 'sensors', interfaces: ['I2C'], tags: ['temperature', 'humidity'], documentationUrl: 'https://pkg.go.dev/tinygo.org/x/drivers/hts221' },
    { name: 'LIS2MDL', package: 'tinygo.org/x/drivers/lis2mdl', description: '3-axis magnetometer', category: 'sensors', interfaces: ['I2C', 'SPI'], tags: ['magnetometer', 'compass'], documentationUrl: 'https://pkg.go.dev/tinygo.org/x/drivers/lis2mdl' },
    { name: 'LIS3DH', package: 'tinygo.org/x/drivers/lis3dh', description: '3-axis accelerometer', category: 'sensors', interfaces: ['I2C', 'SPI'], tags: ['accelerometer', 'motion'], documentationUrl: 'https://pkg.go.dev/tinygo.org/x/drivers/lis3dh' },
    { name: 'LPS22HB', package: 'tinygo.org/x/drivers/lps22hb', description: 'Pressure sensor', category: 'sensors', interfaces: ['I2C', 'SPI'], tags: ['pressure', 'altitude'], documentationUrl: 'https://pkg.go.dev/tinygo.org/x/drivers/lps22hb' },
    { name: 'LSM6DS3', package: 'tinygo.org/x/drivers/lsm6ds3', description: '6-axis IMU', category: 'sensors', interfaces: ['I2C', 'SPI'], tags: ['imu', 'accelerometer', 'gyroscope'], documentationUrl: 'https://pkg.go.dev/tinygo.org/x/drivers/lsm6ds3' },
    { name: 'LSM9DS1', package: 'tinygo.org/x/drivers/lsm9ds1', description: '9-axis IMU', category: 'sensors', interfaces: ['I2C', 'SPI'], tags: ['imu', 'accelerometer', 'gyroscope', 'magnetometer'], documentationUrl: 'https://pkg.go.dev/tinygo.org/x/drivers/lsm9ds1' },
    { name: 'MMA8653', package: 'tinygo.org/x/drivers/mma8653', description: '3-axis accelerometer', category: 'sensors', interfaces: ['I2C'], tags: ['accelerometer', 'motion'], documentationUrl: 'https://pkg.go.dev/tinygo.org/x/drivers/mma8653' },
    { name: 'MPU6050', package: 'tinygo.org/x/drivers/mpu6050', description: '6-axis IMU', category: 'sensors', interfaces: ['I2C'], tags: ['imu', 'accelerometer', 'gyroscope'], documentationUrl: 'https://pkg.go.dev/tinygo.org/x/drivers/mpu6050' },
    { name: 'SHT3x', package: 'tinygo.org/x/drivers/sht3x', description: 'Temperature & humidity sensor', category: 'sensors', interfaces: ['I2C'], tags: ['temperature', 'humidity'], documentationUrl: 'https://pkg.go.dev/tinygo.org/x/drivers/sht3x' },
    { name: 'TSL2561', package: 'tinygo.org/x/drivers/tsl2561', description: 'Light-to-digital converter', category: 'sensors', interfaces: ['I2C'], tags: ['light', 'lux'], documentationUrl: 'https://pkg.go.dev/tinygo.org/x/drivers/tsl2561' },
    { name: 'VEML6070', package: 'tinygo.org/x/drivers/veml6070', description: 'UV light sensor', category: 'sensors', interfaces: ['I2C'], tags: ['uv', 'light'], documentationUrl: 'https://pkg.go.dev/tinygo.org/x/drivers/veml6070' },
    { name: 'VL53L1X', package: 'tinygo.org/x/drivers/vl53l1x', description: 'Time-of-flight distance sensor', category: 'sensors', interfaces: ['I2C'], tags: ['distance', 'lidar', 'tof'], documentationUrl: 'https://pkg.go.dev/tinygo.org/x/drivers/vl53l1x' },

    // Displays
    { name: 'GC9A01', package: 'tinygo.org/x/drivers/gc9a01', description: 'Round LCD display driver', category: 'displays', interfaces: ['SPI'], tags: ['lcd', 'round', 'color'], documentationUrl: 'https://pkg.go.dev/tinygo.org/x/drivers/gc9a01' },
    { name: 'HD44780', package: 'tinygo.org/x/drivers/hd44780', description: 'Character LCD display', category: 'displays', interfaces: ['GPIO', 'I2C'], tags: ['lcd', 'character'], documentationUrl: 'https://pkg.go.dev/tinygo.org/x/drivers/hd44780' },
    { name: 'HUB75', package: 'tinygo.org/x/drivers/hub75', description: 'RGB LED matrix panels', category: 'displays', interfaces: ['GPIO'], tags: ['led', 'matrix', 'rgb'], documentationUrl: 'https://pkg.go.dev/tinygo.org/x/drivers/hub75' },
    { name: 'ILI9341', package: 'tinygo.org/x/drivers/ili9341', description: 'TFT LCD display driver', category: 'displays', interfaces: ['SPI'], tags: ['lcd', 'tft', 'color'], documentationUrl: 'https://pkg.go.dev/tinygo.org/x/drivers/ili9341' },
    { name: 'MAX7219', package: 'tinygo.org/x/drivers/max7219', description: '7-segment/LED matrix driver', category: 'displays', interfaces: ['SPI'], tags: ['led', '7-segment', 'matrix'], documentationUrl: 'https://pkg.go.dev/tinygo.org/x/drivers/max7219' },
    { name: 'PCD8544', package: 'tinygo.org/x/drivers/pcd8544', description: 'Nokia 5110 LCD', category: 'displays', interfaces: ['SPI'], tags: ['lcd', 'monochrome'], documentationUrl: 'https://pkg.go.dev/tinygo.org/x/drivers/pcd8544' },
    { name: 'SH1106', package: 'tinygo.org/x/drivers/sh1106', description: 'OLED display driver', category: 'displays', interfaces: ['I2C', 'SPI'], tags: ['oled', 'monochrome'], documentationUrl: 'https://pkg.go.dev/tinygo.org/x/drivers/sh1106' },
    { name: 'SSD1306', package: 'tinygo.org/x/drivers/ssd1306', description: 'OLED display driver', category: 'displays', interfaces: ['I2C', 'SPI'], tags: ['oled', 'monochrome'], documentationUrl: 'https://pkg.go.dev/tinygo.org/x/drivers/ssd1306' },
    { name: 'SSD1331', package: 'tinygo.org/x/drivers/ssd1331', description: 'Color OLED display', category: 'displays', interfaces: ['SPI'], tags: ['oled', 'color'], documentationUrl: 'https://pkg.go.dev/tinygo.org/x/drivers/ssd1331' },
    { name: 'SSD1351', package: 'tinygo.org/x/drivers/ssd1351', description: 'Color OLED display', category: 'displays', interfaces: ['SPI'], tags: ['oled', 'color'], documentationUrl: 'https://pkg.go.dev/tinygo.org/x/drivers/ssd1351' },
    { name: 'ST7735', package: 'tinygo.org/x/drivers/st7735', description: 'TFT LCD display driver', category: 'displays', interfaces: ['SPI'], tags: ['lcd', 'tft', 'color'], documentationUrl: 'https://pkg.go.dev/tinygo.org/x/drivers/st7735' },
    { name: 'ST7789', package: 'tinygo.org/x/drivers/st7789', description: 'TFT LCD display driver', category: 'displays', interfaces: ['SPI'], tags: ['lcd', 'tft', 'color'], documentationUrl: 'https://pkg.go.dev/tinygo.org/x/drivers/st7789' },
    { name: 'TM1637', package: 'tinygo.org/x/drivers/tm1637', description: '7-segment LED display', category: 'displays', interfaces: ['GPIO'], tags: ['led', '7-segment'], documentationUrl: 'https://pkg.go.dev/tinygo.org/x/drivers/tm1637' },
    { name: 'Waveshare E-Paper', package: 'tinygo.org/x/drivers/waveshare-epd', description: 'E-Paper display', category: 'displays', interfaces: ['SPI'], tags: ['e-paper', 'e-ink'], documentationUrl: 'https://pkg.go.dev/tinygo.org/x/drivers/waveshare-epd' },

    // Motors
    { name: 'L293X', package: 'tinygo.org/x/drivers/l293x', description: 'DC motor driver', category: 'motors', interfaces: ['GPIO', 'PWM'], tags: ['motor', 'dc', 'h-bridge'], documentationUrl: 'https://pkg.go.dev/tinygo.org/x/drivers/l293x' },
    { name: 'L9110X', package: 'tinygo.org/x/drivers/l9110x', description: 'DC motor driver', category: 'motors', interfaces: ['GPIO', 'PWM'], tags: ['motor', 'dc'], documentationUrl: 'https://pkg.go.dev/tinygo.org/x/drivers/l9110x' },
    { name: 'PCA9685', package: 'tinygo.org/x/drivers/pca9685', description: '16-channel PWM/Servo driver', category: 'motors', interfaces: ['I2C'], tags: ['pwm', 'servo', 'led'], documentationUrl: 'https://pkg.go.dev/tinygo.org/x/drivers/pca9685' },
    { name: 'Servo', package: 'tinygo.org/x/drivers/servo', description: 'Servo motor control', category: 'motors', interfaces: ['PWM'], tags: ['servo', 'motor'], documentationUrl: 'https://pkg.go.dev/tinygo.org/x/drivers/servo' },
    { name: 'TMC2209', package: 'tinygo.org/x/drivers/tmc2209', description: 'Trinamic stepper motor driver with UART', category: 'motors', interfaces: ['UART'], tags: ['stepper', 'motor', 'trinamic', 'silent'], documentationUrl: 'https://pkg.go.dev/tinygo.org/x/drivers/tmc2209' },
    { name: 'TMC5160', package: 'tinygo.org/x/drivers/tmc5160', description: 'Trinamic high-power stepper driver with SPI', category: 'motors', interfaces: ['SPI'], tags: ['stepper', 'motor', 'trinamic', 'high-power'], documentationUrl: 'https://pkg.go.dev/tinygo.org/x/drivers/tmc5160' },

    // Communication
    { name: 'ESP-AT', package: 'tinygo.org/x/drivers/espat', description: 'ESP8266/ESP32 WiFi module (AT commands)', category: 'communication', interfaces: ['UART'], tags: ['wifi', 'esp8266', 'esp32'], documentationUrl: 'https://pkg.go.dev/tinygo.org/x/drivers/espat' },
    { name: 'HC-06', package: 'tinygo.org/x/drivers/hc06', description: 'Bluetooth serial module', category: 'communication', interfaces: ['UART'], tags: ['bluetooth', 'serial'], documentationUrl: 'https://pkg.go.dev/tinygo.org/x/drivers/hc06' },
    { name: 'LoRa', package: 'tinygo.org/x/drivers/lora', description: 'LoRa radio module', category: 'communication', interfaces: ['SPI'], tags: ['lora', 'radio', 'wireless'], documentationUrl: 'https://pkg.go.dev/tinygo.org/x/drivers/lora' },
    { name: 'MQTT', package: 'tinygo.org/x/drivers/net/mqtt', description: 'MQTT client', category: 'communication', interfaces: ['Network'], tags: ['mqtt', 'iot', 'messaging'], documentationUrl: 'https://pkg.go.dev/tinygo.org/x/drivers/net/mqtt' },
    { name: 'RTL8720DN', package: 'tinygo.org/x/drivers/rtl8720dn', description: 'WiFi/BLE module', category: 'communication', interfaces: ['SPI'], tags: ['wifi', 'bluetooth'], documentationUrl: 'https://pkg.go.dev/tinygo.org/x/drivers/rtl8720dn' },
    { name: 'SX126x', package: 'tinygo.org/x/drivers/sx126x', description: 'LoRa transceiver', category: 'communication', interfaces: ['SPI'], tags: ['lora', 'radio'], documentationUrl: 'https://pkg.go.dev/tinygo.org/x/drivers/sx126x' },
    { name: 'SX127x', package: 'tinygo.org/x/drivers/sx127x', description: 'LoRa transceiver', category: 'communication', interfaces: ['SPI'], tags: ['lora', 'radio'], documentationUrl: 'https://pkg.go.dev/tinygo.org/x/drivers/sx127x' },
    { name: 'WS2812', package: 'tinygo.org/x/drivers/ws2812', description: 'NeoPixel/WS2812 addressable LEDs', category: 'leds', interfaces: ['GPIO'], tags: ['neopixel', 'addressable', 'rgb'], documentationUrl: 'https://pkg.go.dev/tinygo.org/x/drivers/ws2812' },

    // Storage
    { name: 'AT24CX', package: 'tinygo.org/x/drivers/at24cx', description: 'I2C EEPROM', category: 'storage', interfaces: ['I2C'], tags: ['eeprom', 'memory'], documentationUrl: 'https://pkg.go.dev/tinygo.org/x/drivers/at24cx' },
    { name: 'Flash', package: 'tinygo.org/x/drivers/flash', description: 'SPI flash memory', category: 'storage', interfaces: ['SPI'], tags: ['flash', 'memory'], documentationUrl: 'https://pkg.go.dev/tinygo.org/x/drivers/flash' },
    { name: 'SD Card', package: 'tinygo.org/x/drivers/sdcard', description: 'SD/MMC card reader', category: 'storage', interfaces: ['SPI'], tags: ['sdcard', 'storage', 'filesystem'], documentationUrl: 'https://pkg.go.dev/tinygo.org/x/drivers/sdcard' },

    // Audio
    { name: 'Buzzer', package: 'tinygo.org/x/drivers/buzzer', description: 'Piezo buzzer', category: 'audio', interfaces: ['PWM'], tags: ['buzzer', 'sound', 'piezo'], documentationUrl: 'https://pkg.go.dev/tinygo.org/x/drivers/buzzer' },
    { name: 'I2S', package: 'tinygo.org/x/drivers/i2s', description: 'I2S audio interface', category: 'audio', interfaces: ['I2S'], tags: ['audio', 'digital', 'dac'], documentationUrl: 'https://pkg.go.dev/tinygo.org/x/drivers/i2s' },

    // Input
    { name: 'Keypad 4x4', package: 'tinygo.org/x/drivers/keypad4x4', description: '4x4 matrix keypad', category: 'input', interfaces: ['GPIO'], tags: ['keypad', 'matrix', 'buttons'], documentationUrl: 'https://pkg.go.dev/tinygo.org/x/drivers/keypad4x4' },
    { name: 'Rotary', package: 'tinygo.org/x/drivers/rotary', description: 'Rotary encoder', category: 'input', interfaces: ['GPIO'], tags: ['encoder', 'rotary', 'dial'], documentationUrl: 'https://pkg.go.dev/tinygo.org/x/drivers/rotary' },
    { name: 'Touch', package: 'tinygo.org/x/drivers/touch', description: 'Capacitive touch interface', category: 'input', interfaces: ['ADC'], tags: ['touch', 'capacitive'], documentationUrl: 'https://pkg.go.dev/tinygo.org/x/drivers/touch' },

    // LEDs
    { name: 'APA102', package: 'tinygo.org/x/drivers/apa102', description: 'APA102/DotStar addressable LEDs', category: 'leds', interfaces: ['SPI'], tags: ['dotstar', 'addressable', 'rgb'], documentationUrl: 'https://pkg.go.dev/tinygo.org/x/drivers/apa102' },
    { name: 'IS31FL3731', package: 'tinygo.org/x/drivers/is31fl3731', description: 'LED matrix driver', category: 'leds', interfaces: ['I2C'], tags: ['led', 'matrix'], documentationUrl: 'https://pkg.go.dev/tinygo.org/x/drivers/is31fl3731' },
];

// Cache duration: 24 hours in milliseconds
const CACHE_DURATION_MS = 24 * 60 * 60 * 1000;

interface CachedDrivers {
    drivers: Driver[];
    timestamp: number;
}

export class DriverService {
    private drivers: Driver[] = [];
    private readonly onDidChangeDriversEmitter = new vscode.EventEmitter<Driver[]>();
    public readonly onDidChangeDrivers = this.onDidChangeDriversEmitter.event;
    private readonly CACHE_KEY = 'tinygo.driversCache';

    constructor(private context: vscode.ExtensionContext) {
        this.drivers = [...KNOWN_DRIVERS];
    }

    async initialize(): Promise<void> {
        // Try to load from cache first
        const cached = this.getCachedDrivers();
        if (cached) {
            this.drivers = cached;
            this.onDidChangeDriversEmitter.fire(this.drivers);
            return;
        }

        // Fetch from GitHub, fall back to static list on failure
        await this.fetchAndCacheDrivers();
    }

    async refreshDrivers(): Promise<void> {
        // Force refresh from GitHub
        await this.fetchAndCacheDrivers();
    }

    private getCachedDrivers(): Driver[] | null {
        const cached = this.context.globalState.get<CachedDrivers>(this.CACHE_KEY);
        if (!cached) {
            return null;
        }

        // Check if cache is still valid
        if (Date.now() - cached.timestamp > CACHE_DURATION_MS) {
            return null;
        }

        return cached.drivers;
    }

    private async setCachedDrivers(drivers: Driver[]): Promise<void> {
        const cached: CachedDrivers = {
            drivers,
            timestamp: Date.now()
        };
        await this.context.globalState.update(this.CACHE_KEY, cached);
    }

    private async fetchAndCacheDrivers(): Promise<void> {
        try {
            const fetchedDrivers = await this.fetchDriversFromGitHub();
            if (fetchedDrivers.length > 0) {
                this.drivers = fetchedDrivers;
                await this.setCachedDrivers(fetchedDrivers);
            } else {
                // Fall back to static list
                this.drivers = [...KNOWN_DRIVERS];
            }
        } catch (error) {
            console.error('Failed to fetch drivers from GitHub:', error);
            // Fall back to static list
            this.drivers = [...KNOWN_DRIVERS];
        }
        this.onDidChangeDriversEmitter.fire(this.drivers);
    }

    private fetchDriversFromGitHub(): Promise<Driver[]> {
        return new Promise((resolve) => {
            const options = {
                hostname: 'api.github.com',
                path: '/repos/tinygo-org/drivers/contents?ref=release',
                method: 'GET',
                headers: {
                    'User-Agent': 'TinyGo-VSCode-Extension',
                    'Accept': 'application/vnd.github.v3+json'
                }
            };

            const req = https.request(options, (res) => {
                let data = '';
                res.on('data', (chunk) => { data += chunk; });
                res.on('end', () => {
                    try {
                        if (res.statusCode !== 200) {
                            console.error(`GitHub API returned status ${res.statusCode}`);
                            resolve([]);
                            return;
                        }

                        const contents = JSON.parse(data);
                        const drivers: Driver[] = [];

                        for (const item of contents) {
                            // Only process directories that aren't excluded
                            if (item.type !== 'dir') {
                                continue;
                            }

                            const dirName = item.name.toLowerCase();
                            if (EXCLUDED_DIRS.has(dirName) || dirName.startsWith('.')) {
                                continue;
                            }

                            // Create driver entry from metadata or generate generic one
                            const metadata = DRIVER_METADATA[dirName];
                            const driver: Driver = {
                                name: this.formatDriverName(dirName),
                                package: `tinygo.org/x/drivers/${dirName}`,
                                description: metadata?.description || `${this.formatDriverName(dirName)} driver`,
                                category: metadata?.category || 'sensors',
                                interfaces: metadata?.interfaces || ['I2C'],
                                tags: metadata?.tags || [dirName],
                                documentationUrl: `https://pkg.go.dev/tinygo.org/x/drivers/${dirName}`
                            };

                            drivers.push(driver);
                        }

                        // Sort drivers by name
                        drivers.sort((a, b) => a.name.localeCompare(b.name));
                        resolve(drivers);
                    } catch (parseError) {
                        console.error('Failed to parse GitHub API response:', parseError);
                        resolve([]);
                    }
                });
            });

            req.on('error', (error) => {
                console.error('GitHub API request failed:', error);
                resolve([]);
            });

            req.setTimeout(10000, () => {
                req.destroy();
                resolve([]);
            });

            req.end();
        });
    }

    private formatDriverName(dirName: string): string {
        // Handle special cases
        const specialNames: Record<string, string> = {
            'bme280': 'BME280',
            'bmp180': 'BMP180',
            'bmp280': 'BMP280',
            'dht': 'DHT',
            'ds18b20': 'DS18B20',
            'hd44780': 'HD44780',
            'ili9341': 'ILI9341',
            'ssd1306': 'SSD1306',
            'ws2812': 'WS2812',
            'apa102': 'APA102',
            'tmc2209': 'TMC2209',
            'tmc5160': 'TMC5160',
            'mcp2515': 'MCP2515',
            'nrf24': 'NRF24',
            'sx126x': 'SX126x',
            'sx127x': 'SX127x',
            'pca9685': 'PCA9685',
            'max7219': 'MAX7219',
            'at24cx': 'AT24CX',
            'mpu6050': 'MPU6050',
            'gc9a01': 'GC9A01',
            'st7735': 'ST7735',
            'st7789': 'ST7789',
            'espat': 'ESP-AT',
            'wifinina': 'WiFiNINA',
            'sdcard': 'SD Card',
            'i2s': 'I2S',
        };

        if (specialNames[dirName]) {
            return specialNames[dirName];
        }

        // Default: uppercase first letter of each word
        return dirName
            .split(/[-_]/)
            .map(word => word.charAt(0).toUpperCase() + word.slice(1))
            .join(' ');
    }

    getDrivers(): Driver[] {
        return [...this.drivers];
    }

    getDriversByCategory(category: DriverCategory): Driver[] {
        return this.drivers.filter(d => d.category === category);
    }

    getDriver(name: string): Driver | undefined {
        return this.drivers.find(d => d.name === name);
    }

    searchDrivers(query: string): Driver[] {
        const lowerQuery = query.toLowerCase();
        return this.drivers.filter(driver =>
            driver.name.toLowerCase().includes(lowerQuery) ||
            driver.description.toLowerCase().includes(lowerQuery) ||
            driver.tags.some(tag => tag.toLowerCase().includes(lowerQuery))
        );
    }

    async installDriver(driver: Driver): Promise<boolean> {
        const workspaceFolder = vscode.workspace.workspaceFolders?.[0];
        if (!workspaceFolder) {
            vscode.window.showErrorMessage('No workspace folder open');
            return false;
        }

        return new Promise((resolve) => {
            const proc = cp.spawn('go', ['get', driver.package], {
                cwd: workspaceFolder.uri.fsPath
            });

            let output = '';
            proc.stdout?.on('data', (data) => { output += data.toString(); });
            proc.stderr?.on('data', (data) => { output += data.toString(); });

            proc.on('close', (code) => {
                if (code === 0) {
                    vscode.window.showInformationMessage(`Installed driver: ${driver.name}`);
                    resolve(true);
                } else {
                    vscode.window.showErrorMessage(`Failed to install driver: ${output}`);
                    resolve(false);
                }
            });
        });
    }

    async showDriverDocs(driver: Driver): Promise<void> {
        if (driver.documentationUrl) {
            vscode.env.openExternal(vscode.Uri.parse(driver.documentationUrl));
        }
    }

    async showDriverExample(driver: Driver): Promise<void> {
        // Open example from tinygo-org/drivers repo
        const exampleUrl = `https://github.com/tinygo-org/drivers/tree/release/examples/${driver.name.toLowerCase()}`;
        vscode.env.openExternal(vscode.Uri.parse(exampleUrl));
    }

    getDriverInfo(driver: Driver): string {
        const lines = [
            `# ${driver.name}`,
            '',
            driver.description,
            '',
            `**Package:** \`${driver.package}\``,
            '',
            `**Interfaces:** ${driver.interfaces.join(', ')}`,
            '',
            `**Category:** ${driver.category}`,
        ];

        if (driver.tags.length > 0) {
            lines.push('', `**Tags:** ${driver.tags.join(', ')}`);
        }

        lines.push('', '## Installation', '', '```go', `import "${driver.package}"`, '```', '');
        lines.push('Or run:', '', '```bash', `go get ${driver.package}`, '```');

        return lines.join('\n');
    }

    dispose(): void {
        this.onDidChangeDriversEmitter.dispose();
    }
}
