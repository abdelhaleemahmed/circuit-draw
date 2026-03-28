// Quick Voltage Probe — reads all analog pins
// Tutorial: Lesson 10 - Troubleshooting Guide
// Use this to diagnose circuits by reading voltages at test points

void setup() {
  Serial.begin(115200);
  Serial.println("# Voltage Probe - All Analog Pins");
  Serial.println("# Connect test points to A0-A5");
}

void loop() {
  for (int pin = A0; pin <= A5; pin++) {
    float v = analogRead(pin) * 5.0 / 1023.0;
    Serial.print("A");
    Serial.print(pin - A0);
    Serial.print("=");
    Serial.print(v, 3);
    Serial.print("V  ");
  }
  Serial.println();
  delay(1000);
}
