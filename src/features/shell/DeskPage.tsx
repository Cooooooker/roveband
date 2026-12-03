// A desktop page on the night-sail grid (DESIGN.md, Desktop layout): its actions and search on the drag band, its
// eyebrow and title top-leading, its content between the navigation and the player capsules.
import { View, type JSX, type ViewStyle } from "nsh";
import { t } from "nsh/i18n";
import { searchText, setSearchText } from "../../store/nav";
import { SearchField } from "../../ui/Controls";
import { Eyebrow, PageTitle } from "../../ui/Surfaces";
import { DESK, deskContent, dockShown } from "./insets";

export function DeskPage(props: {
  eyebrow?: string;
  title: string;
  titleSize?: "page" | "display";
  /** The title row's motion (Discover's city rising into place). */
  titleStyle?: ViewStyle;
  /** Before the title, on its center line (the locate mark). */
  lead?: JSX.Element;
  /** Under the title (the place and its sky). */
  below?: JSX.Element;
  /** On the drag band, before search. */
  actions?: JSX.Element;
  search?: boolean;
  /** The content starts at the window's top and the header floats over it (Discover's globe). */
  headerOver?: boolean;
  /** With `headerOver`: the width the floating header leaves free at the trailing end (a column it must not cover). */
  headerClear?: number;
  /** With `headerOver`: where the floating header ends, from the window's top, as it lays out (text size, wrapping). */
  onHeaderBottom?: (y: number) => void;
  children: JSX.Element;
  testID?: string;
}) {
  const bottom = () => (dockShown() ? deskContent.bottom : DESK.edge);
  const header = (
    <View class="gap-1" style={{ pointerEvents: "box-none" }} onLayout={({ bounds }) => props.onHeaderBottom?.(DESK.header + bounds.size.height)}>
      <If when={props.eyebrow}>{(text) => <Eyebrow testID="eyebrow">{text()}</Eyebrow>}</If>
      <View class="flex-row items-center gap-2" style={props.titleStyle}>
        {props.lead}
        <PageTitle size={props.titleSize}>{props.title}</PageTitle>
      </View>
      {props.below}
    </View>
  );
  return (
    <View class="flex-1" testID={props.testID}>
      <If
        when={props.headerOver}
        else={
          <View class="flex-1 gap-4" style={{ paddingTop: DESK.header, paddingLeft: deskContent.start, paddingRight: deskContent.end, paddingBottom: bottom() }}>
            {header}
            <View class="flex-1">{props.children}</View>
          </View>
        }
      >
        <View class="absolute inset-0" style={{ paddingLeft: deskContent.start, paddingRight: deskContent.end, paddingBottom: bottom() }}>
          {props.children}
        </View>
        <View class="absolute" style={{ top: DESK.header, left: deskContent.start, right: deskContent.end + (props.headerClear ?? 0), pointerEvents: "box-none" }}>
          {header}
        </View>
      </If>
      <View
        desktop={{ windowDrag: true }}
        class="absolute flex-row items-center justify-end gap-2"
        style={{ top: 0, height: DESK.band, left: deskContent.start, right: deskContent.end }}
      >
        {props.actions}
        <If when={props.search}>
          <View style={{ width: 240 }}>
            <SearchField variant="glass" value={searchText()} onChange={setSearchText} placeholder={t("search.placeholderShort")} testID="search" />
          </View>
        </If>
      </View>
    </View>
  );
}
