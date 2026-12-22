/** Same label the web saves (HomeCourseSelector), without repeating identical names. */
export function courseDisplayName(c: { course_name?: string | null; club_name?: string | null }): string {
  const course = c.course_name || c.club_name || 'Course';
  return c.club_name && c.club_name !== course ? `${course} - ${c.club_name}` : course;
}
