// A page of stations: a virtualized list that owns the page's scrolling, with the page's own header above the rows.
import { List, View, type JSX } from "nsh";
import type { Station } from "../../data/stations";
import { phoneBottom } from "../shell/insets";
import { StationRow } from "./StationRow";
import { Glass } from "../../ui/Glass";
import { isPhone } from "../../ui/motion";

export function StationList(props: {
  stations: readonly Station[];
  header?: JSX.Element;
  empty?: JSX.Element;
  /** A line under each name in place of its place (history's time). */
  note?: (station: Station) => string;
  testID?: string;
}) {
  if (!isPhone) {
    return (
      <Glass class="flex-1 overflow-hidden">
        <List
          each={props.stations}
          keyExtractor={(s) => s.id}
          estimatedItemSize={52}
          testID={props.testID}
          class="flex-1"
          scrollbar={false}
          contentClass="px-2"
          header={props.header ? <View class="gap-3 px-2 pb-2 pt-4">{props.header}</View> : <View style={{ height: 8 }} />}
          empty={props.empty}
          footer={<View style={{ height: 8 }} />}
        >
          {(station) => <StationRow station={station()} note={props.note?.(station())} />}
        </List>
      </Glass>
    );
  }
  return (
    <View class="flex-1" style={{ paddingBottom: phoneBottom() }}>
      <Glass class="flex-1 overflow-hidden">
        <List
          each={props.stations}
          keyExtractor={(s) => s.id}
          estimatedItemSize={62}
          testID={props.testID}
          class="flex-1"
          scrollbar={false}
         
          contentClass="px-2"
          header={props.header ? <View class="gap-3 px-2 pb-2 pt-4">{props.header}</View> : <View style={{ height: 8 }} />}
          empty={props.empty}
          footer={<View style={{ height: 8 }} />}
        >
          {(station) => <StationRow station={station()} note={props.note?.(station())} />}
        </List>
      </Glass>
    </View>
  );
}
