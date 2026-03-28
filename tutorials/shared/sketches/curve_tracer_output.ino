// Curve Tracer: IC vs VCE at multiple IB levels
// Tutorial: Lesson 6 - Transistor Characteristics (Method 2)
//
// Circuit:
//   D9  → 10kohm → 10uF cap → collector (VCE sweep via filtered PWM)
//   D10 → 10kohm → 10uF cap → 10kohm → base (IB control via filtered PWM)
//   10ohm sense resistor in emitter path
//   A0 = VCE, A1 = voltage across sense resistor
//
// Output: CSV via Serial at 115200 baud
//   Format: VCE,IC_mA

const int PWM_VCE = 9;    // PWM for VCE sweep
const int PWM_IB  = 10;   // PWM for IB control
const int PIN_VCE = A0;   // measure VCE
const int PIN_IC  = A1;   // measure IC via sense resistor

const float R_SENSE = 10.0;  // sense resistor in ohms

void setup() {
  Serial.begin(115200);
  pinMode(PWM_VCE, OUTPUT);
  pinMode(PWM_IB, OUTPUT);

  Serial.println("# Curve Tracer: IC vs VCE");
  Serial.println("# Format: VCE(V),IC(mA)");
}

void loop() {
  // Sweep at 3 different base current levels
  int ib_steps[] = {10, 20, 40};  // PWM values for IB

  for (int step = 0; step < 3; step++) {
    analogWrite(PWM_IB, ib_steps[step]);
    delay(500);  // wait for RC filter to settle

    Serial.print("# IB step: PWM=");
    Serial.println(ib_steps[step]);

    // Sweep VCE from 0 to 5V
    for (int pwm = 0; pwm <= 255; pwm += 5) {
      analogWrite(PWM_VCE, pwm);
      delay(50);  // settle time (increase to 100-200ms if noisy)

      // Average 4 readings for better accuracy
      long sumVCE = 0, sumIC = 0;
      for (int i = 0; i < 4; i++) {
        sumVCE += analogRead(PIN_VCE);
        sumIC  += analogRead(PIN_IC);
      }

      float vce = (sumVCE / 4.0) * 5.0 / 1023.0;
      float v_sense = (sumIC / 4.0) * 5.0 / 1023.0;
      float ic_mA = (v_sense / R_SENSE) * 1000.0;

      Serial.print(vce, 3);
      Serial.print(",");
      Serial.println(ic_mA, 2);
    }
  }

  // Stop after one sweep
  analogWrite(PWM_VCE, 0);
  analogWrite(PWM_IB, 0);
  Serial.println("# Done");
  while (1);
}
