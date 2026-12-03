// A page of stations: a virtualized list that owns the page's scrolling, with the page's own header above the rows.
import { List, View, type JSX } from "nsh";
import type { Station } from "../../data/stations";
import { noteScroll } from "../../store/scrolling";
import { useInsets } from "../shell/insets";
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
  const insets = useInsets();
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
    <List
      each={props.stations}
      keyExtractor={(s) => s.id}
      estimatedItemSize={58}
      testID={props.testID}
      class="flex-1"
      scrollbar={false}
      onScroll={noteScroll}
      contentClass={insets.contentClass}
      header={props.header ? <View class="gap-3 pb-2">{props.header}</View> : undefined}
      empty={props.empty}
      footer={<View style={{ height: insets.bottom() }} />}
    >
      {(station, index) => (
        <StationRow station={station()} note={props.note?.(station())} last={index() === props.stations.length - 1} />
      )}
    </List>
  );
}
