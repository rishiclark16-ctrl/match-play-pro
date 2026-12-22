import { LegalScreen, TERMS } from '../features/legal';

export default function Route() {
  return <LegalScreen doc={TERMS} testID="terms-screen" privacyLink />;
}
