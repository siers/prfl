import OpenSheetMusicDisplay from '../lib/OpenSheetMusicDisplay'
import { notesToMusic, sheetToNotes } from '../lib/MusicXML'
import { parseSheet } from '../lib/SheetNotation'
import { Note } from '@stringsync/musicxml/dist/generated/elements'

// One MusicXML measure per parsed measure; beams are left to the engraver.
function serializedSheet(source: string): Note[][] {
  const { measures, errors } = parseSheet(source)

  errors.length > 0 && console.warn('sheet notation:', errors)

  return sheetToNotes(measures)
}

export default function SheetOSMD({ sheet }: { sheet: string }) {
  const xml = notesToMusic(serializedSheet(sheet))

  return <OpenSheetMusicDisplay file={xml} />
}
