
export enum Module {
  Fitness = 'fitness',
  Traffic = 'traffic'
}

export enum Page {
  Dashboard = 'dashboard',
  Weekly = 'weekly',
  Scanner = 'scanner',
  Profile = 'profile',
  TrafficRules = 'traffic_rules',
  RoadSigns = 'road_signs',
  SafetyTips = 'safety_tips',
  Quiz = 'quiz'
}

export interface UserProfile {
  name: string;
  goal: 'Build Muscle' | 'Lose Weight' | 'Maintain' | 'Get Lean';
  location: 'Home' | 'Gym';
  religion: string;
  dietType: string;
}

export interface Exercise {
  name: string;
  sets: string;
  reps: string;
  instructions: string;
  isCompleted?: boolean;
}

export interface Meal {
  name: string;
  calories: number;
  macros: { p: number; c: number; f: number };
  isCompleted?: boolean;
}

export interface DayPlan {
  day: string;
  workout: {
    title: string;
    isRestDay: boolean;
    exercises: Exercise[];
  };
  meals: Meal[];
}

export interface WeeklyPlan {
  days: DayPlan[];
}

export interface TrafficRule {
  title: string;
  content: string;
  imagePrompt: string;
}

export interface RoadSign {
  type: 'Warning' | 'Mandatory' | 'Informatory';
  name: string;
  meaning: string;
  symbol: string;
}

export interface QuizQuestion {
  question: string;
  options: string[];
  correctAnswer: number;
}
