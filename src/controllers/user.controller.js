import { asyncHandler } from "../utils/asyncHandler.js";
import {ApiError} from  "../utils/ApiError.js"
import {User} from "../models/user.model.js"
import { Video } from "../models/video.model.js";
import {uploadOnCloudinary, deleteFromCloudinary} from "../utils/cloudinary.js"
import { ApiResponse } from "../utils/ApiResponse.js";
import jwt from 'jsonwebtoken'
import mongoose from "mongoose";
import fs from "fs";

const cleanupTempFiles = (files) => {
    if (!files) return;
    Object.values(files).flat().forEach((file) => {
        if (file?.path && fs.existsSync(file.path)) {
            try {
                fs.unlinkSync(file.path);
            } catch (err) {
                console.error("[cleanup] failed to remove temp file:", file.path, err);
            }
        }
    });
};

const toHttps = (url) => {
    if (!url || typeof url !== "string") return url;
    return url.replace(/^http:\/\//i, "https://");
};

const mediaUrl = (assetOrUrl) => {
    if (!assetOrUrl) return "";
    if (typeof assetOrUrl === "string") return toHttps(assetOrUrl);
    return toHttps(assetOrUrl?.secure_url || assetOrUrl?.url || "");
};

const normalizeUserMedia = (userDoc) => {
    if (!userDoc) return userDoc;
    const user = typeof userDoc.toObject === "function" ? userDoc.toObject() : { ...userDoc };
    user.avatar = mediaUrl(user.avatar);
    user.coverImage = mediaUrl(user.coverImage);
    return user;
};


//acess and refresh token method
//always try to make variable name more readable and useful
//we dont need the asynchandler because we are not handling we request
// instead we are handling a internal function so its not required
//here user is a document or object which has all the properties defiend by us. 
const generateAcessandRefreshToken= async(userId)=>{
    try {
        // It will find the user based on userId provided
        const user=await User.findById(userId)
        // generate the refresh and acess Tokens from methods(which are built in user model called through user)
        const accessToken=user.generateAccessToken()
        const refreshToken=user.generateRefreshToken()
        // store the refreshToken in database(same as user.email so user.refreshToken already made in userSchema)
        user.refreshToken=refreshToken
        await user.save({validateBeforeSave:false})
        return {accessToken,refreshToken}

    } catch (error) {
        throw new ApiError(500,"Something went wrong while generating refresh and access token")
    }
}


// RESGISTER USER (tested!)
const registerUser= asyncHandler(async (req,res,)=>{

    /*res.status(200).json({
        message:"Hello this is my fist testing!"
    })*/
    
    //1. Take data from frontend
        //you can also say extracting data from req
    const {fullName,email,username,password}= req.body
    const normalizedFullName = fullName?.trim()
    const normalizedEmail = email?.trim()?.toLowerCase()
    const normalizedPassword = password?.trim()
    const normalizedUsername =
        username?.trim()?.toLowerCase() ||
        normalizedEmail?.split("@")?.[0] ||
        normalizedFullName?.replace(/\s+/g, "")?.toLowerCase()
    //console.log("This gives the details about the body",req.body)
    /*console.log("email",email);
    console.log("fullname",fullname);*/

    //2. VALIDATION FOR EMPTY FIELDS
        //throw below method we have to write if condition for many entities.
    
        /*if(fullname===""){
        throw new ApiError(400,"fullname is required")
        }*/
        //so in most cases we write it through this way.
    if (!normalizedFullName || !normalizedEmail || !normalizedPassword) {
        cleanupTempFiles(req.files);
        throw new ApiError(400,"Full name, email and password are required")
    }
    if (!normalizedUsername) {
        cleanupTempFiles(req.files);
        throw new ApiError(400,"Unable to generate username")
    }
    //3. Validation in exisitence of user
        //you can also say extracting data from req also use find function both are almost same findOne return the first found object
        //you can also say extracting data from req simply pass the username to check but we can also say extracting data from req give multiple condition through this. 
    const existedUser= await User.findOne(
        {
            $or:[{username: normalizedUsername},{email: normalizedEmail}]
        }
    )
    if(existedUser){
        cleanupTempFiles(req.files);
        throw new ApiError(409,"User email or username is already exists!");
    }
        //in routes we have added a middleware, it adds additional fields in request(req)
        //so in express req.body gives us access of bodies data, same way in multer gives us req.files gives us files access
        //it is used to take path of the file, avatar object gives many properties like png, jpg but 
        //we wants its first property which gives us path property[0] ,it can also say extracting data from req also be write as req.files.avatar.path
    
    //4. CHECK FOR IMAGES AND AVATAR
    const avatarLocalPath = req.files?.avatar?.[0]?.path;
    const coverImageLocalPath = req.files?.coverImage?.[0]?.path;
    
    //5. UPLOAD THEM TO CLOUDINARY
        //it takes time to upload file on clodinary so use, await
    const avatar= avatarLocalPath ? await uploadOnCloudinary(avatarLocalPath) : null
    const coverImage= coverImageLocalPath ? await uploadOnCloudinary(coverImageLocalPath) : null
    const fallbackAvatar = `https://ui-avatars.com/api/?name=${encodeURIComponent(normalizedFullName)}&background=random`
    

    //6. CREATE USER OBJECT AND SEND DATA TO DATABASE
        //whenever we talk to db we get two problems: first we can also say extracting data from req get errors (we can also say extracting data from req handle it by asyncHandler) another is
        //db is in other continent so we use the await for it 
    const user =await User.create({
        fullName: normalizedFullName,
        avatar: mediaUrl(avatar) || fallbackAvatar,
        coverImage: mediaUrl(coverImage) || "",// coverimage can be empty also
        email: normalizedEmail,
        password: normalizedPassword,
        username: normalizedUsername,
    })
    //6.5 and 7, CHECK IF USER IS CREATED OR NOT 
        //the data given by you is not the only data created in mongodb, mongodb add an extra "_id" with every entity
        //now using this we can also say extracting data from req remove the password and refrence token by using "_id" property "select()"      
    const createdUser= await User.findById(user._id).select(
        "-password -refreshToken"
        //select function by default select everything in _id
        //so the entitiy we dont want to select we add it in the string with '-' sign,
        // and space as a sepearator between them
    )
    if(!createdUser) throw new ApiError(500,"Something went wrong while registering the user")

    //8. RESPONSE
        //you can directly send createdUser data into json
    return await res.status(201).json(
        new ApiResponse(200,normalizeUserMedia(createdUser),"User registered Successfully!")
    )
})

// LOGIN USER (tested!)

 const LoginUser= asyncHandler(async(req,res)=>{

    //1. Take data from user
    const { username, email, password } = req.body
    const normalizedUsername = username?.trim()?.toLowerCase()
    const normalizedEmail = email?.trim()?.toLowerCase()
    const normalizedPassword = password?.trim()
    
    //2. username and email validation
    if((!normalizedUsername && !normalizedEmail) || !normalizedPassword) {
        throw new ApiError(400,"Email/username and password are required!")
    }
    
    //3. Check user exists in databse through username or email
        //we can check it separately also eg: if(!User.findOne({username})) throw new ApiError(400,"Username is incorrect!")
    const user =await User.findOne({
        $or:[{username: normalizedUsername}, {email: normalizedEmail}]
     })

    if(!user) throw new ApiError(400,"User does't exist!")
    
    //4. check the user's password
    const isPasswordValid =await user.isPasswordCorrect(normalizedPassword)
    if(!isPasswordValid) throw new ApiError(400,"Invalid user credentials!")

    //5. Generate Acess and Refresh Tokens
        //since it will be a most frequent and usable code so make a method for your convenience
        //since the below method return us access and refresh Token, destructe it same as req.body 
    const {refreshToken,accessToken} =await generateAcessandRefreshToken(user._id)
    
    //6. Send them in cookie
        //since we have access the user data when we didnt pass the refreshToken here in this user variable the refreshToken is empty
        //so it is upto us either update the object(which is refreshToken) or another fire an call to database to acess details without sensitive details.
        // this is optional inform which you want to send to user after logged in 
        //this is during testing time i was receiving a error like converting circular structure to JSON, it was 
        //because when we fetch data from db it came into text format but we are sending data in json response so it convert the incoming data from
        //db into json thats why use .json in end.
        const LoggedInUser = await User.findById(user._id).select("-password -refreshToken")

        //whenever we want to send cookies we have to design options(basically a object) for cookies
        const isProduction = process.env.NODE_ENV === "production"
        const options = {
            httpOnly: true,
            secure: isProduction,
            sameSite: isProduction ? "none" : "lax"
        }
        // now we have to send user a response
         return res
         .status(200)
         .cookie("accessToken",accessToken,options)
         .cookie("refreshToken",refreshToken,options)
         .json(
            new ApiResponse(
                200,
                {
                user:normalizeUserMedia(LoggedInUser),accessToken,
                refreshToken
            },
            "User logged In Successfully"
        )
         )
} )

// LOGOUT USER (tested!)

const logoutUser= asyncHandler(async(req,res)=>{
    //For logout user it is an easy task 1. remove the cookies from user browser 2.remove refreshToken from database
    
    /* but here is a problem howto get user details we cant request user to again pass the username to logout
    so remember your old concept of middleware(ki jaa rahe ho! par mujhse milte jaana ) means before logout meet me, also remmber
    how we used to send the media files(images) through multer which is a middleware , what we used to do we attach the .files middleware to
    our req(which is a object) and send req.files and pass cookies through req.cookie etc also we use upload.fields which is a middleware and in same
    we use app.use(cookieParser()) here we are injecting the cookieParser middleware in app through which we can use it later like res.cookie, and we can access it twoway 
    in req and res , so through this we can also make our own custom middleware to logout
    and whenever user pass the request through req to logout we attach the req.customLogoutMiddleware */  
    // now we have made the middleware verifyJwt which add user details in req.user
     
    await User.findByIdAndUpdate(req.user._id,{
        $unset:{
            refreshToken: 1
        }
    },
        {
            new: true
        }
    )
    const isProduction = process.env.NODE_ENV === "production"
    const options = {
        httpOnly: true,
        secure: isProduction,
        sameSite: isProduction ? "none" : "lax"
    }
    return res
    .status(200)
    .clearCookie("refreshToken",options)
    .clearCookie("accessToken",options).json(
        new ApiResponse(200,"User Logged Out!")
    )
})//clear cookie take two parameter first cookie name in string and 2nd is options

// Refresh Access Token (tested!)

//this method will help user to login again by just clicking a button through refreshing the refreshToken
//we will first collect refreshToken from user through its cookies and match it with our stored refreshToken in db 
//and give acess to user

const refreshAccessToken=asyncHandler(async(req,res)=>{
    //take refresh token from user browser
    const incomingRefreshToken =req.cookies.refreshToken|| req.body.refreshToken
    // if user has no refresh token then through error
    if(!incomingRefreshToken) throw new ApiError(401,"Unauthorize Access!") 
    
    // now we decoded refresh token to verify,which we easily get from jwt.verify(token,secret) it gives decoded inform    
   try {
     const decodedToken =jwt.verify(incomingRefreshToken,process.env.REFRESH_TOKEN_SECRET)
     //since we decoded the refreshToken which has _id, so through this we can get access to user
     const user = await User.findById(decodedToken?._id)
     // if someone pass the fake refreshTOken and user didn't exist through error!
     if(!user) throw new ApiError(401,"Invalid refresh Token!") 
      
      if(incomingRefreshToken !== user?.refreshToken) throw new ApiError(401,"Refresh Token is expired or Used")
      
      //now give login access to user and generate random new Tokens 
      const isProduction = process.env.NODE_ENV === "production"
      const options={
         httpOnly:true,
         secure: isProduction,
         sameSite: isProduction ? "none" : "lax"
      }
      const {accessToken, refreshToken} =await  generateAcessandRefreshToken(user._id) 
      return res
      .status(200)
      .cookie("accessToken",accessToken,options )
      .cookie("refreshToken",refreshToken,options)
      .json(
         new ApiResponse(200,{
             accessToken, refreshToken
         },"Acess Token Refreshed!")
      )
   } catch (error) {
    throw new ApiError(401,"Invalid refresh Token!")
   }
})

//Change Current Password (tested!)

const changeCurrentPassword = asyncHandler(async (req, res) => {
    const oldPassword = req.body?.oldPassword?.trim() || "";
    const newPassword = req.body?.newPassword?.trim() || "";
    const confirmPassword = req.body?.confirmPassword?.trim() || "";

    if (!oldPassword || !newPassword || !confirmPassword) {
        throw new ApiError(400, "All password fields are required!");
    }

    if (newPassword.length < 6) {
        throw new ApiError(400, "New password must be at least 6 characters!");
    }

    if (newPassword !== confirmPassword) {
        throw new ApiError(400, "New Password is not equal to Confirm Password!");
    }

    const user = await User.findById(req.user._id);
    if (!user) {
        throw new ApiError(404, "User not found!");
    }

    const checkoldPassword = await user.isPasswordCorrect(oldPassword);
    if (!checkoldPassword) {
        throw new ApiError(400, "Invalid Old Password!");
    }

    user.password = newPassword;
    await user.save({ validateBeforeSave: false });

    return res.status(200).json(new ApiResponse(200, {}, "Password changed successfully!"));
});

//Get Current User (tested!)

const getCurrentUser= asyncHandler(async(req,res)=>{
    return res.status(200)
    .json(new ApiResponse(200,normalizeUserMedia(req.user),"User fetched Successfully!"))
})

//Update Account Details (tested!)

const UpdateAccountDetails = asyncHandler(async (req, res) => {
    const trimmedFullName = req.body?.fullName?.trim() || "";
    const normalizedEmail = req.body?.email?.trim()?.toLowerCase() || "";

    if (!trimmedFullName || !normalizedEmail) {
        throw new ApiError(400, "Full Name and Email are required!");
    }

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)) {
        throw new ApiError(400, "Please enter a valid email address!");
    }

    const emailInUse = await User.findOne({
        email: normalizedEmail,
        _id: { $ne: req.user?._id },
    }).select("_id");

    if (emailInUse) {
        throw new ApiError(409, "Email is already in use");
    }

    const user = await User.findByIdAndUpdate(
        req.user?._id,
        {
            $set: {
                fullName: trimmedFullName,
                email: normalizedEmail,
            },
        },
        { new: true }
    ).select("-password -refreshToken");

    return res
        .status(200)
        .json(new ApiResponse(200, normalizeUserMedia(user), "Account Details Changed Successfully!"));
});
//Advice if you have to update file in db like coverImage, Avatar then keep it in a different controller,endpoints
// it is a standard, if user only wants to update its image give save option and hit endpoint there,so we dont have to
//save whole user text data in db again and again to reduce the congestion in network.

// Update Avatar (tested!)

const UpdateUserAvatar = asyncHandler(async (req, res) => {
    const AvatarLocalPath = req.file?.path;
    if (!AvatarLocalPath) throw new ApiError(400, "Upload avatar!");

    const existingUser = await User.findById(req.user?._id).select("avatar");
    const previousAvatar = existingUser?.avatar;

    const avatar = await uploadOnCloudinary(AvatarLocalPath);
    const nextAvatar = mediaUrl(avatar);
    if (!nextAvatar) throw new ApiError(400, "Error in Uploading on avatar!");

    const user = await User.findByIdAndUpdate(
        req.user?._id,
        {
            $set: {
                avatar: nextAvatar,
            },
        },
        { new: true }
    ).select("-password -refreshToken");

    if (previousAvatar && previousAvatar !== nextAvatar) {
        await deleteFromCloudinary(previousAvatar, "image");
    }

    return res
        .status(200)
        .json(new ApiResponse(200, normalizeUserMedia(user), "Avatar Changed Successfully!"));
});

const UpdateUserCover = asyncHandler(async (req, res) => {
    const CoverLocalPath = req.file?.path;
    if (!CoverLocalPath) throw new ApiError(400, "Upload Cover image!");

    const existingUser = await User.findById(req.user?._id).select("coverImage");
    const previousCover = existingUser?.coverImage;

    const coverImg = await uploadOnCloudinary(CoverLocalPath);
    const nextCover = mediaUrl(coverImg);
    if (!nextCover) throw new ApiError(400, "Error in Uploading on Cover img!");

    const user = await User.findByIdAndUpdate(
        req.user?._id,
        {
            $set: {
                coverImage: nextCover,
            },
        },
        { new: true }
    ).select("-password -refreshToken");

    if (previousCover && previousCover !== nextCover) {
        await deleteFromCloudinary(previousCover, "image");
    }

    return res
        .status(200)
        .json(new ApiResponse(200, normalizeUserMedia(user), "Cover img Changed Successfully!"));
});
//(tested!)
// Get user details to display on profile using aggrgation pipelines

const getUserChannelProfile = asyncHandler(async (req, res) => {
    const normalizedUsername = req.params?.username?.trim()?.toLowerCase();
    if (!normalizedUsername) {
        throw new ApiError(400, "Username is missing!");
    }

    const viewerId = req.user?._id ? new mongoose.Types.ObjectId(req.user._id) : null;

    const channel = await User.aggregate([
        {
            $match: {
                username: normalizedUsername,
            },
        },
        {
            $lookup: {
                from: "subscriptions",
                localField: "_id",
                foreignField: "channel",
                as: "subscribers",
            },
        },
        {
            $lookup: {
                from: "subscriptions",
                localField: "_id",
                foreignField: "subscriber",
                as: "subscribed",
            },
        },
        {
            $lookup: {
                from: "videos",
                localField: "_id",
                foreignField: "owner",
                pipeline: [
                    {
                        $match: {
                            isPublished: { $ne: false },
                        },
                    },
                    {
                        $project: { _id: 1 },
                    },
                ],
                as: "ownedVideos",
            },
        },
        {
            $addFields: {
                videosCount: {
                    $size: "$ownedVideos",
                },
                subscribersCount: {
                    $size: "$subscribers",
                },
                channelsSubscribedToCount: {
                    $size: "$subscribed",
                },
                isSubscribed: viewerId
                    ? {
                          $in: [viewerId, "$subscribers.subscriber"],
                      }
                    : false,
            },
        },
        {
            $sort: {
                videosCount: -1,
                subscribersCount: -1,
                createdAt: 1,
            },
        },
        {
            $limit: 1,
        },
        {
            $project: {
                _id: 1,
                username: 1,
                fullName: 1,
                fullname: "$fullName",
                videosCount: 1,
                subscribersCount: 1,
                channelsSubscribedToCount: 1,
                isSubscribed: 1,
                avatar: 1,
                coverImage: 1,
            },
        },
    ]);

    if (!channel.length) {
        throw new ApiError(404, "Channel does not exist!");
    }

    return res
        .status(200)
        .json(new ApiResponse(200, normalizeUserMedia(channel[0]), "User channel fetched successfully!"));
});

//Get user watch History (tested!)

const getUserWatchHistory = asyncHandler(async (req, res) => {
    const userDoc = await User.findById(req.user._id)
        .select("watchHistory watchHistoryTimestamps")
        .lean();

    const orderedIds = Array.isArray(userDoc?.watchHistory) ? userDoc.watchHistory : [];
    if (orderedIds.length === 0) {
        return res
            .status(200)
            .json(new ApiResponse(200, [], "Watch history fetched successfully!"));
    }

    const watchedAtMap = new Map();
    for (const entry of userDoc?.watchHistoryTimestamps || []) {
        if (entry?.video) {
            watchedAtMap.set(entry.video.toString(), entry.watchedAt);
        }
    }

    const videos = await Video.aggregate([
        {
            $match: {
                _id: { $in: orderedIds },
                isPublished: { $ne: false },
            },
        },
        {
            $lookup: {
                from: "users",
                localField: "owner",
                foreignField: "_id",
                pipeline: [
                    {
                        $project: {
                            _id: 1,
                            fullName: 1,
                            username: 1,
                            avatar: 1,
                        },
                    },
                ],
                as: "ownerDetails",
            },
        },
        {
            $unwind: {
                path: "$ownerDetails",
                preserveNullAndEmptyArrays: true,
            },
        },
        {
            $project: {
                _id: 1,
                title: 1,
                description: 1,
                videoFile: 1,
                thumbnail: 1,
                duration: 1,
                views: 1,
                createdAt: 1,
                ownerDetails: 1,
            },
        },
    ]);

    const videoMap = new Map(videos.map((v) => [v._id.toString(), v]));
    const ordered = [];
    const seen = new Set();

    for (const rawId of orderedIds) {
        const key = rawId?.toString();
        if (!key || seen.has(key)) continue;
        const vid = videoMap.get(key);
        if (!vid) continue;
        seen.add(key);
        ordered.push({
            ...vid,
            videoFile: toHttps(vid.videoFile),
            thumbnail: toHttps(vid.thumbnail),
            ownerDetails: vid.ownerDetails
                ? {
                      ...vid.ownerDetails,
                      avatar: toHttps(vid.ownerDetails.avatar),
                  }
                : null,
            owner: vid.ownerDetails
                ? {
                      ...vid.ownerDetails,
                      avatar: toHttps(vid.ownerDetails.avatar),
                  }
                : null,
            watchedAt: watchedAtMap.get(key) || vid.createdAt,
        });
    }

    return res
        .status(200)
        .json(new ApiResponse(200, ordered, "Watch history fetched successfully!"));
});

const removeFromWatchHistory = asyncHandler(async (req, res) => {
    const { videoId } = req.params;
    if (!videoId || !mongoose.Types.ObjectId.isValid(videoId)) {
        throw new ApiError(400, "Invalid Video ID!");
    }

    const videoObjId = new mongoose.Types.ObjectId(videoId);
    await User.updateOne(
        { _id: req.user._id },
        {
            $pull: {
                watchHistory: videoObjId,
                watchHistoryTimestamps: { video: videoObjId },
            },
        }
    );

    return res
        .status(200)
        .json(new ApiResponse(200, {}, "Video removed from watch history!"));
});




//STEPS REQUIRED TO MAKE A REGISTER PAGE
/*  1. get user details from frontend
    2. validation -not empty
    3. check if user is already exists:username , email
    4. check for images, check for avatar
    5. upload them to cloudinary, check avatar
    6. create user-object(because mongoDb is a no sql type where we have to make objects)
     create entry in db
    7. remove password and refresh token field from response
    8. check for user creation    
    9. return res

    all the users detail from frontend comes from req(it can also say extracting data from req come from body, form,json etc)*/


//STEPS REQUIRED TO MAKE LOGIN PAGE
/*  1. Take data from req.body
    2. check valiidation on email or username
    3. find the user in databse
    4. check password
    5. generate access and refresh token
    6.send them in cookie(we send secure cookies which stored in client's browser)
    7. send the response.*/

/* KEYNOTE: "req.files" refers to an object containing an array of uploaded files
 when multiple files are submitted under the same form field, while
  "req.file" refers to a single uploaded file object, used when only one file is expected per form field*/  

const clearWatchHistory = asyncHandler(async (req, res) => {
    const user = await User.findByIdAndUpdate(
        req.user?._id,
        {
            $set: {
                watchHistory: [],
                watchHistoryTimestamps: [],
            },
        },
        { new: true }
    ).select("-password -refreshToken");

    return res
        .status(200)
        .json(new ApiResponse(200, normalizeUserMedia(user), "Watch history cleared successfully!"));
});

export {
    registerUser,
    LoginUser,
    logoutUser,
    refreshAccessToken,
    changeCurrentPassword,
    getCurrentUser,
    UpdateAccountDetails,
    UpdateUserAvatar,
    UpdateUserCover,
    getUserChannelProfile,
    getUserWatchHistory,
    removeFromWatchHistory,
    clearWatchHistory,
}
