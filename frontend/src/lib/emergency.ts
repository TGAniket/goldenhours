import { Baby, Brain, CarFront, Droplet, Flame, HeartPulse, Stethoscope, Wind, type LucideIcon } from 'lucide-react'

export interface EmergencyMeta { icon: LucideIcon; hint: string; hindi: string; en: string; hi: string }
/**
 * Icons + short first-aid reminders, keyed by the backend's category codes (labels always come from GET /categories).
 * The Hindi/English text below is general, conservative first-aid wording written for this prototype. It is NOT
 * medical advice and has not been clinically or linguistically reviewed. Calling 112 is always the first instruction.
 */
export const EMERGENCY: Record<string, EmergencyMeta> = {
  heart_attack: { icon: HeartPulse, hint: 'Chest pain, pressure, sweating', hindi: 'दिल का दौरा',
    en: 'Sit the person down, keep them calm and still, and loosen tight clothing. Do not let them walk or drive themselves.',
    hi: 'व्यक्ति को बैठाकर शांत और स्थिर रखें, कसे कपड़े ढीले करें। उन्हें खुद चलने या गाड़ी चलाने न दें।' },
  stroke: { icon: Brain, hint: 'Face droop, arm weakness, slurred speech', hindi: 'स्ट्रोक / लकवा',
    en: 'Note the time symptoms began. Do not give food, drink or medicine. Keep them still and sitting or lying safely.',
    hi: 'लक्षण शुरू होने का समय नोट करें। खाने-पीने की चीज़ या दवा न दें। उन्हें स्थिर और सुरक्षित रखें।' },
  severe_accident: { icon: CarFront, hint: 'Road crash, fall, serious injury', hindi: 'गंभीर दुर्घटना',
    en: 'Do not move the person unless there is immediate danger such as fire or traffic. Keep head and neck still.',
    hi: 'आग या ट्रैफ़िक जैसे तुरंत ख़तरे के बिना व्यक्ति को न हिलाएँ। सिर और गर्दन स्थिर रखें।' },
  breathing_difficulty: { icon: Wind, hint: 'Struggling to breathe, choking, wheeze', hindi: 'साँस लेने में कठिनाई',
    en: 'Help them sit upright and stay calm. Loosen tight clothing. Move to fresh air if there is smoke or fumes.',
    hi: 'उन्हें सीधा बैठाएँ और शांत रखें, कसे कपड़े ढीले करें। धुआँ या गैस हो तो खुली हवा में ले जाएँ।' },
  severe_bleeding: { icon: Droplet, hint: 'Bleeding that will not stop', hindi: 'अत्यधिक रक्तस्राव',
    en: 'Press firmly on the wound with a clean cloth and keep pressing. If it soaks through, add more cloth on top.',
    hi: 'साफ़ कपड़े से घाव को मज़बूती से दबाएँ और दबाए रखें। कपड़ा भीग जाए तो ऊपर और कपड़ा रखें।' },
  burns: { icon: Flame, hint: 'Fire, scald, chemical or electrical burn', hindi: 'जलना',
    en: 'Cool the burn under cool running water for about 20 minutes. Do not apply ice, butter or toothpaste. Cover loosely with clean cloth.',
    hi: 'जले हिस्से को लगभग 20 मिनट ठंडे बहते पानी में रखें। बर्फ़, मक्खन या टूथपेस्ट न लगाएँ। साफ़ कपड़े से हल्का ढकें।' },
  pregnancy_emergency: { icon: Baby, hint: 'Heavy bleeding, severe pain, seizures', hindi: 'गर्भावस्था आपातकाल',
    en: 'Have her lie on her left side and give nothing to eat or drink. Keep maternity records handy.',
    hi: 'उन्हें बाईं करवट लिटाएँ और खाने-पीने को कुछ न दें। मातृत्व संबंधी कागज़ात पास रखें।' },
  other: { icon: Stethoscope, hint: 'Any other urgent medical situation', hindi: 'अन्य आपातकाल',
    en: 'If the person is unresponsive, not breathing normally or in severe distress, call 112 first.',
    hi: 'यदि व्यक्ति बेहोश है, सामान्य रूप से साँस नहीं ले रहा या बहुत तकलीफ़ में है, तो पहले 112 पर कॉल करें।' },
}
export const metaFor = (code: string): EmergencyMeta => EMERGENCY[code] ?? EMERGENCY.other
export const CALL_112_HI = 'तुरंत 112 पर कॉल करें'
