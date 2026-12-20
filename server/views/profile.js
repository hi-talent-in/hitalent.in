import { User } from "../models/user.js";
import axios from "axios";
import qs from "qs";
import { buildProfileUpdate } from "../core/profileFields.js";

// freeCodeCamp's public profile, by username. The username goes in the query
// string (the documented form) and, as before, in the body.
const lookupFreeCodeCamp = async (username) => {
  const result = await axios({
    method: "GET",
    url: "https://api.freecodecamp.org/api/users/get-public-profile",
    params: { username },
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    data: qs.stringify({ username }),
  });
  return result.data;
};

export const updateProfile = async (req, res) => {
  const userId = req.user.userId;
  if (!userId) {
    return res.status(401).json({ message: "Invalid token" });
  }
  const checked = await buildProfileUpdate(req.body, lookupFreeCodeCamp);
  if (checked.status !== 200) {
    return res.status(checked.status).json({ message: checked.message });
  }
  try {
    const user = await User.findOne({ where: { id: userId } });
    if (!user) {
      return res.status(400).json({ message: "Profile not found" });
    }
    await user.update(checked.update);
    return res.status(200).json({ message: "Profile Updated" });
  } catch (error) {
    return res.status(400).json({ message: error.message });
  }
};

export const getProfile = async (req, res) => {
  const userId = req.user.userId;
  if (userId) {
    await User.findOne({ where: { id: userId } })
      .then((user) => {
        const {
          name,
          email,
          linkedinId,
          freeCodeCampId,
          phoneNumber,
          ...rest
        } = user;
        return res.status(200).json({
          name: name,
          email: email,
          phoneNumber: phoneNumber,
          freeCodeCampId: freeCodeCampId || "",
          linkedinId: linkedinId || "",
        });
      })
      .catch((error) => res.status(400).json({ error: "Talent not found" }));
  } else {
    return res.status(401).json({ error: "Invalid token" });
  }
};
