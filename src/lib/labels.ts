import type {
  Category,
  Equipment,
  ExerciseType,
  MeasurementKey,
  Muscle,
  PhotoPose,
  SetType,
} from '@/db/types';

export const MUSCLE_LABEL: Record<Muscle, string> = {
  chest: 'Chest',
  shoulders: 'Shoulders',
  biceps: 'Biceps',
  triceps: 'Triceps',
  forearms: 'Forearms',
  abs: 'Abs',
  obliques: 'Obliques',
  lats: 'Lats',
  upper_back: 'Upper back',
  traps: 'Traps',
  lower_back: 'Lower back',
  glutes: 'Glutes',
  quads: 'Quads',
  hamstrings: 'Hamstrings',
  calves: 'Calves',
  adductors: 'Adductors',
  abductors: 'Abductors',
  neck: 'Neck',
  full_body: 'Full body',
  cardio: 'Cardio',
};

export const EQUIPMENT_LABEL: Record<Equipment, string> = {
  barbell: 'Barbell',
  dumbbell: 'Dumbbell',
  machine: 'Machine',
  cable: 'Cable',
  bodyweight: 'Bodyweight',
  kettlebell: 'Kettlebell',
  band: 'Band',
  smith_machine: 'Smith machine',
  ez_bar: 'EZ bar',
  trap_bar: 'Trap bar',
  plate: 'Plate',
  cardio_machine: 'Cardio machine',
  other: 'Other',
};

export const CATEGORY_LABEL: Record<Category, string> = {
  strength: 'Strength',
  cardio: 'Cardio',
  mobility: 'Mobility',
  power: 'Power',
};

export const EXERCISE_TYPE_LABEL: Record<ExerciseType, string> = {
  weight_reps: 'Weight and reps',
  reps_only: 'Bodyweight reps',
  weighted_bodyweight: 'Weighted bodyweight',
  assisted_bodyweight: 'Assisted bodyweight',
  duration: 'Duration',
  distance_duration: 'Distance and duration',
};

export const SET_TYPE_LABEL: Record<SetType, string> = {
  warmup: 'Warm-up',
  normal: 'Normal',
  drop: 'Drop set',
  failure: 'Failure',
};

export const SET_TYPE_SHORT: Record<SetType, string> = {
  warmup: 'W',
  normal: '',
  drop: 'D',
  failure: 'F',
};

export const MEASUREMENT_LABEL: Record<MeasurementKey, string> = {
  neck: 'Neck',
  shoulders: 'Shoulders',
  chest: 'Chest',
  leftArm: 'Left arm',
  rightArm: 'Right arm',
  leftForearm: 'Left forearm',
  rightForearm: 'Right forearm',
  waist: 'Waist',
  hips: 'Hips',
  leftThigh: 'Left thigh',
  rightThigh: 'Right thigh',
  leftCalf: 'Left calf',
  rightCalf: 'Right calf',
};

export const POSE_LABEL: Record<PhotoPose, string> = {
  front: 'Front',
  side: 'Side',
  back: 'Back',
  other: 'Other',
};

export const WEEKDAY_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
export const WEEKDAY_LONG = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

/** Which inputs a set needs for each exercise type. */
export type SetField = 'weight' | 'reps' | 'duration' | 'distance';
export function fieldsFor(type: ExerciseType): SetField[] {
  switch (type) {
    case 'weight_reps':
    case 'weighted_bodyweight':
    case 'assisted_bodyweight':
      return ['weight', 'reps'];
    case 'reps_only':
      return ['reps'];
    case 'duration':
      return ['duration'];
    case 'distance_duration':
      return ['distance', 'duration'];
  }
}

export function weightFieldLabel(type: ExerciseType, unit: string): string {
  if (type === 'weighted_bodyweight') return `+${unit}`;
  if (type === 'assisted_bodyweight') return `-${unit}`;
  return unit;
}
