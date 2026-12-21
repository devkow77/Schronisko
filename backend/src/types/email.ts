// RODZAJ MAILA WYSYLANEGO PO ZMIANIE STATUSU WNIOSKU ADOPCYJNEGO
export type AdoptionStatusEmailKind =
  | 'accepted'
  | 'rejected'
  | 'cancelled'
  | 'completed'
  | 'cancelled_after_meeting'
  | 'suspended_other_accepted'
  | 'resumed_after_other_failed'
  | 'cancelled_other_adopted'
  | 'expired_no_visit';
