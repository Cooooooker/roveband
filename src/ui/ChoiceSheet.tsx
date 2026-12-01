// A bottom sheet of choices for phones: a title over one list; picking one applies it and closes the sheet.
import { safeArea, Text, View } from "nsh";
import { Sheet } from "nsh/base";
import { type Choice, RadioList } from "./Controls";

/** Long enough to see the check move before the sheet goes. */
const CLOSE_DELAY_MS = 220;

export function ChoiceSheet(props: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  value: string;
  items: (Choice & { note?: string })[];
  onChange: (value: string) => void;
  testID?: string;
}) {
  return (
    <Sheet
      open={props.open}
      onOpenChange={(e) => props.onOpenChange(e.open)}
      side="bottom"
      grabber
      grabberClass="mt-2 mb-3 h-1.5 w-10 self-center rounded-full bg-muted-foreground/40"
      closeOnSwipe
      accessibilityLabel={props.title}
      popupClass="rounded-t-[22px] bg-background"
      backdropClass="bg-scrim"
    >
      <View class="gap-3 px-4" style={{ paddingBottom: safeArea().bottom + 16 }}>
        <Text role="header" class="px-4 text-lg font-semibold text-foreground">
          {props.title}
        </Text>
        <RadioList
          value={props.value}
          items={props.items}
          label={props.title}
          testID={props.testID}
          onChange={(value) => {
            props.onChange(value);
            setTimeout(() => props.onOpenChange(false), CLOSE_DELAY_MS);
          }}
        />
      </View>
    </Sheet>
  );
}
