// Blink LED on pin 13
// Tutorial: Lesson 4 - LED Basics
// Circuit: Arduino pin D13 → 180ohm resistor → Red LED → GND

const int LED_PIN = 13;

void setup() {
  pinMode(LED_PIN, OUTPUT);
}

void loop() {
  digitalWrite(LED_PIN, HIGH);  // LED on
  delay(1000);                  // wait 1 second
  digitalWrite(LED_PIN, LOW);   // LED off
  delay(1000);                  // wait 1 second
}
