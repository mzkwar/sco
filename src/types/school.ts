export type SchoolStatus = 'completed' | 'in_progress' | 'pending';

export interface School {
  id: string;
  serial: number;
  name: string;
  stage: string;
  gender: string;
  neighborhood: string;
  coordinates: string;
  phone: string;
  principal: string;
  zone: string;
  fat: string;
  status: SchoolStatus;
  notes: string;
  photos?: string[];
  updatedAt: string;
  updatedBy?: string;
}

export interface SchoolLocationGroup {
  groupKey: string;
  siteSerial: number;
  coordinates: string;
  schools: School[];
  primarySchool: School;
  neighborhood: string;
  zone: string;
  fat: string;
  status: SchoolStatus;
  notes: string;
  photos: string[];
  updatedAt: string;
}
