// Transfer Characteristic: IC vs VBE
// Tutorial: Lesson 6 - Transistor Characteristics (Method 2)
//
// Circuit: Same as curve_tracer_output.ino
//   Additional: A2 measures VBE
//
// Output: CSV via Serial at 115200 baud
//   Format: VBE(V),IC(mA)

const int PWM_VCE = 9;
const int PWM_IB  = 10;
const int PIN_IC  = A1;
const int PIN_VBE = A2;

const float R_SENSE = 10.0;

void setup() {
  Serial.begin(115200);
  pinMode(PWM_VCE, OUTPUT);
  pinMode(PWM_IB, OUTPUT);

  Serial.println("# Transfer Curve: IC vs VBE");
  Serial.println("# VCE held at ~4V");
  Serial.println("# Format: VBE(V),IC(mA)");
}

void loop() {
  Serial.println("# --- Transfer Curve ---");

  for (int pwm = 0; pwm <= 255; pwm += 2) {
    analogWrite(PWM_IB, pwm);   // sweep base voltage
    analogWrite(PWM_VCE, 200);  // keep VCE constant ~4V
    delay(30);

    // Average 4 readings
    long sumVBE = 0, sumIC = 0;
    for (int i = 0; i < 4; i++) {
      sumVBE += analogRead(PIN_VBE);
      sumIC  += analogRead(PIN_IC);
    }

    float vbe = (sumVBE / 4.0) * 5.0 / 1023.0;
    float v_sense = (sumIC / 4.0) * 5.0 / 1023.0;
    float ic_mA = (v_sense / R_SENSE) * 1000.0;

    Serial.print(vbe, 3);
    Serial.print(",");
    Serial.println(ic_mA, 2);
  }

  analogWrite(PWM_IB, 0);
  analogWrite(PWM_VCE, 0);
  Serial.println("# Done");
  while (1);
}
