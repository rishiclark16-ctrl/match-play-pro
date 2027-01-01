import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription,
  AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { namesHave } from '@/lib/missingHandicaps';

/** Asked before tee-off, so nobody plays off scratch without the group knowing. */
export function MissingHandicapDialog({ names, onAdd, onPlayWithout }: {
  /** Empty = closed. */
  names: string[];
  onAdd: () => void;
  onPlayWithout: () => void;
}) {
  return (
    <AlertDialog open={names.length > 0} onOpenChange={o => !o && onAdd()}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{names.length ? namesHave(names) : ''} no handicap</AlertDialogTitle>
          <AlertDialogDescription>Your games use handicap strokes. Add a number, or play them off scratch with no strokes.</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel className="min-h-11" onClick={onPlayWithout}>Play with no strokes</AlertDialogCancel>
          <AlertDialogAction className="min-h-11" onClick={onAdd}>Add a handicap</AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
