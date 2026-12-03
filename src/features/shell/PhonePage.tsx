// A phone page on the night-sail layout (DESIGN.md, Phone layout): its eyebrow and title, its actions and search as
// glass buttons at the title's trailing edge; search opens across the header's row.
import { createMotion, reduceMotion, signal, View, type JSX, type ViewStyle } from "nsh";
import { t } from "nsh/i18n";
import { searchText, setSearchText } from "../../store/nav";
import { Button, IconButton } from "../../ui/Button";
import { SearchField } from "../../ui/Controls";
import { duration, easing } from "../../ui/motion";
import { Eyebrow, PageTitle } from "../../ui/Surfaces";

export function PhonePage(props: {
  eyebrow?: string;
  title: string;
  titleSize?: "page" | "display";
  titleStyle?: ViewStyle;
  lead?: JSX.Element;
  below?: JSX.Element;
  actions?: JSX.Element;
  search?: boolean;
  children: JSX.Element;
  testID?: string;
}) {
  const open = signal(false);
  const reveal = createMotion();
  const show = () => {
    open.set(true);
    if (reduceMotion()) return;
    reveal.opacity.set(0);
    reveal.translateX.set(16);
    reveal.opacity.timing(1, { duration: duration.base, easing: easing.enter });
    reveal.translateX.timing(0, { duration: duration.base, easing: easing.enter });
  };
  const close = () => {
    setSearchText("");
    open.set(false);
  };
  return (
    <View class="flex-1" testID={props.testID}>
      <If
        when={props.search && (open() || !!searchText())}
        else={
          <View class="flex-row items-start gap-2 px-4 pb-3 pt-1">
            <View class="flex-1 gap-0.5">
              <If when={props.eyebrow}>{(text) => <Eyebrow testID="eyebrow">{text()}</Eyebrow>}</If>
              <View class="flex-row items-center gap-1.5" style={props.titleStyle}>
                {props.lead}
                <PageTitle size={props.titleSize}>{props.title}</PageTitle>
              </View>
              {props.below}
            </View>
            <View class="flex-row items-center gap-2 pt-1">
              {props.actions}
              <If when={props.search}>
                <IconButton icon="search" label={t("search.open")} variant="glass" extent={40} onPress={show} testID="search-open" />
              </If>
            </View>
          </View>
        }
      >
        <View class="flex-row items-center gap-2 px-4 pb-3 pt-1" style={reveal.style}>
          <View class="flex-1">
            <SearchField value={searchText()} onChange={setSearchText} placeholder={t("search.placeholder")} autoFocus variant="glass" testID="search" />
          </View>
          <Button label={t("common.cancel")} variant="ghost" size="sm" onPress={close} />
        </View>
      </If>
      <View class="flex-1">{props.children}</View>
    </View>
  );
}
