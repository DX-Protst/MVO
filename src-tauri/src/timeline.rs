use std::collections::HashMap;

/// Photos have no intrinsic duration, but a point marker still occupies visual
/// space. Treat a photo as occupying this short window for lane packing so that
/// photos taken at the same moment or within the same minute never stack on one
/// another. The timeline still renders them as point markers; this window is
/// only a collision guard.
pub const PHOTO_LANE_WINDOW_MS: i64 = 60_000;

/// A video clip ready to be placed on the automatic timeline.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct LaneInput {
    pub id: String,
    pub start_ms: i64,
    pub end_ms: i64,
}

/// Assign clips to the lowest available lane.
///
/// Clips are processed by start time, then longest first, then stable id. A
/// lane can be reused only when the previous clip ends at or before the next
/// start. Photos are packed with a one-minute visual guard window (see
/// `PHOTO_LANE_WINDOW_MS`), so nearby photos and overlapping video/audio
/// intervals are placed on separate lanes. Longest-first at equal starts makes
/// that rule work without special cases. The greedy first-fit approach is
/// optimal for interval graphs: it uses the minimum possible number of lanes.
pub fn assign_lanes(inputs: &[LaneInput]) -> (HashMap<String, usize>, usize) {
    let mut sorted: Vec<&LaneInput> = inputs.iter().collect();
    sorted.sort_by(|a, b| {
        a.start_ms
            .cmp(&b.start_ms)
            .then_with(|| b.end_ms.cmp(&a.end_ms))
            .then_with(|| a.id.cmp(&b.id))
    });

    let mut lane_ends: Vec<i64> = Vec::new();
    let mut assignment = HashMap::with_capacity(sorted.len());

    for clip in sorted {
        let available = lane_ends
            .iter()
            .enumerate()
            .find(|(_, end)| **end <= clip.start_ms)
            .map(|(index, _)| index);

        let lane = match available {
            Some(index) => {
                lane_ends[index] = clip.end_ms;
                index
            }
            None => {
                lane_ends.push(clip.end_ms);
                lane_ends.len() - 1
            }
        };
        assignment.insert(clip.id.clone(), lane);
    }

    (assignment, lane_ends.len())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn clip(id: &str, start: i64, end: i64) -> LaneInput {
        LaneInput {
            id: id.to_string(),
            start_ms: start,
            end_ms: end,
        }
    }

    #[test]
    fn overlapping_clips_use_different_lanes() {
        let (lanes, count) = assign_lanes(&[
            clip("camera-a", 0, 60_000),
            clip("camera-b", 10_000, 55_000),
        ]);
        assert_eq!(count, 2);
        assert_ne!(lanes["camera-a"], lanes["camera-b"]);
    }

    #[test]
    fn touching_intervals_can_share_a_lane() {
        let (lanes, count) = assign_lanes(&[clip("a", 0, 1000), clip("b", 1000, 2000)]);
        assert_eq!(count, 1);
        assert_eq!(lanes["a"], lanes["b"]);
    }

    #[test]
    fn non_overlapping_clips_reuse_the_first_lane() {
        let (lanes, count) = assign_lanes(&[
            clip("a", 0, 1000),
            clip("b", 3000, 4500),
            clip("c", 1500, 2200),
        ]);
        assert_eq!(count, 1);
        assert_eq!(lanes.values().next(), Some(&0));
    }

    #[test]
    fn lane_assignment_uses_the_minimum_number_of_lanes() {
        let (lanes, count) = assign_lanes(&[
            clip("a", 0, 1000),
            clip("b", 100, 3000),
            clip("c", 200, 4000),
        ]);
        assert_eq!(count, 3);
        assert_eq!(
            lanes.values().copied().collect::<std::collections::HashSet<_>>().len(),
            3
        );
    }

    #[test]
    fn equal_start_and_end_times_are_ordered_by_id() {
        let first = assign_lanes(&[clip("a", 0, 1000), clip("b", 0, 1000)]);
        let second = assign_lanes(&[clip("b", 0, 1000), clip("a", 0, 1000)]);
        assert_eq!(first.0, second.0);
        assert_ne!(first.0["a"], first.0["b"]);
    }

    #[test]
    fn later_long_clip_does_not_steal_an_earlier_reusable_lane_unfairly() {
        let (lanes, count) = assign_lanes(&[
            clip("long", 0, 10_000),
            clip("short-a", 1_000, 2_000),
            clip("short-b", 3_000, 4_000),
            clip("middle", 5_000, 15_000),
        ]);
        assert_eq!(count, 2);
        assert_eq!(lanes["long"], 0);
        assert_eq!(lanes["short-a"], 1);
        assert_eq!(lanes["short-a"], lanes["short-b"]);
        assert_eq!(lanes["middle"], 1);
    }

    #[test]
    fn nearby_photos_use_different_lanes() {
        let (lanes, count) = assign_lanes(&[
            clip("photo-a", 500, 500 + PHOTO_LANE_WINDOW_MS),
            clip("photo-b", 500, 500 + PHOTO_LANE_WINDOW_MS),
        ]);
        assert_eq!(count, 2);
        assert_ne!(lanes["photo-a"], lanes["photo-b"]);
    }

    #[test]
    fn a_photo_at_video_start_does_not_share_the_video_lane() {
        let (lanes, count) = assign_lanes(&[
            clip("video", 500, 2_500),
            clip("photo", 500, 500 + PHOTO_LANE_WINDOW_MS),
        ]);
        assert_eq!(count, 2);
        assert_ne!(lanes["video"], lanes["photo"]);
    }

    #[test]
    fn photos_more_than_one_minute_apart_can_reuse_a_lane() {
        let (lanes, count) = assign_lanes(&[
            clip("photo-a", 500, 500 + PHOTO_LANE_WINDOW_MS),
            clip("photo-b", 500 + PHOTO_LANE_WINDOW_MS, 500 + 2 * PHOTO_LANE_WINDOW_MS),
        ]);
        assert_eq!(count, 1);
        assert_eq!(lanes["photo-a"], lanes["photo-b"]);
    }
}
