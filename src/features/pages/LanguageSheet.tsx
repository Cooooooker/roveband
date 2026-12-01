// The language picker on phones: a bottom sheet of the five choices.
import { t } from "nsh/i18n";
import { currentLanguage, type Language, languageChoices, setLanguage } from "../../store/language";
import { ChoiceSheet } from "../../ui/ChoiceSheet";

export function LanguageSheet(props: { open: boolean; onOpenChange: (open: boolean) => void }) {
  return (
    <ChoiceSheet
      open={props.open}
      onOpenChange={props.onOpenChange}
      title={t("settings.language")}
      value={currentLanguage()}
      items={languageChoices()}
      onChange={(value) => setLanguage(value as Language)}
      testID="language-option"
    />
  );
}
